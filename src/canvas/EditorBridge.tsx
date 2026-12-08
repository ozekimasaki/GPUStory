import { useEffect, useRef } from 'react';
import { applyTransform, createMarquee, labelComponent, pickComponents, useEditor, useGpuCanvas } from './adapter';
import type { Camera, GpuCanvas, Layer, Rect, TransformEvent } from './adapter';
import { clampTransform, collectEdits, instanceKeyOf, type ElementEdit } from './edits';

export interface EditorApi {
  set(layers: Iterable<Element | Element[]>): void;
  clear(): void;
}

interface EditorBridgeProps {
  onSelection: (layers: Layer[]) => void;
  onApi: (api: EditorApi | null) => void;
  onDrill?: (el: Element) => void;
  edit?: boolean;
  snap?: boolean;
  bounds?: Rect;
  onEdits?: (items: { key: string; edit: ElementEdit }[]) => void;
  onNodeRects?: (items: { key: string; rect: Rect }[], phase: TransformEvent['phase']) => void;
}

// 編集モードのピック: .sc-frame-content の中だけを対象にし、フレームのラベルや背景は選ばせない。
function pickContent(element: Element, canvas: GpuCanvas): Element[] {
  const node = canvas.getNodeOf(element);
  const content = node?.querySelector('.sc-frame-content');
  if (!content || element === content || !content.contains(element)) return [];
  const out: Element[] = [];
  for (let at: Element | null = element; at && at !== content; at = at.parentElement) out.unshift(at);
  return out;
}

const CLICK_SLOP = 4;

// getElementRect はフレーム単位でキャッシュされ、同一タスク内の style 変更を反映しない。
// 補正にはレイアウトを即時評価する getBoundingClientRect から変換した値を使う。
// ノード部分木が非対話（選択中など）だと getBoundingClientRect がカメラ変換前の
// 座標を返すことがあるため、変換の有無を content の実測幅から求め、
// content からの相対位置でワールド座標を組み立てる。
function measureNow(canvas: GpuCanvas, el: HTMLElement): Rect | null {
  const container = el.closest('.sc-frame-content');
  const base = container instanceof HTMLElement ? canvas.getElementRect(container) : null;
  if (!container || !base || !(base.width > 0)) return null;
  const b = el.getBoundingClientRect();
  const cb = container.getBoundingClientRect();
  const scale = cb.width / base.width;
  if (!(scale > 0) || (b.width === 0 && b.height === 0)) return null;
  return {
    x: base.x + (b.left - cb.left) / scale,
    y: base.y + (b.top - cb.top) / scale,
    width: b.width / scale,
    height: b.height / scale,
  };
}

export function EditorBridge({ onSelection, onApi, onDrill, edit = false, snap = true, bounds, onEdits, onNodeRects }: EditorBridgeProps) {
  const canvas = useGpuCanvas();
  const selectionRef = useRef<Layer[]>([]);
  const scopeLostRef = useRef(false);
  const spaceRef = useRef(false);
  const prevSnap = useRef(snap);
  const latest = useRef({ onEdits, onNodeRects, bounds });
  latest.current = { onEdits, onNodeRects, bounds };
  const handleSelection = (layers: Layer[]) => {
    selectionRef.current = layers;
    scopeLostRef.current = false;
    onSelection(layers);
  };

  const label = (layer: Layer): string | null => {
    const el = layer[0];
    if (canvas && canvas.getNodeOf(el) === el) return 'cell';
    return el.getAttribute('aria-label') ?? el.getAttribute('role') ?? el.tagName.toLowerCase();
  };

  const { set, clear } = useEditor(
    edit
      ? {
          pick: pickContent,
          trigger: 'click',
          hover: true,
          marquee: true,
          labels: true,
          snap,
          label,
          onChange: handleSelection,
          onTransform: (event: TransformEvent) => {
            if (!canvas) return;
            const clamped = latest.current.bounds ? clampTransform(canvas, event, latest.current.bounds) : event;
            (window as unknown as Record<string, unknown>).__scLastTransform = { phase: event.phase, kind: event.kind, from: event.from, to: event.to, clamped: clamped.to };
            const nodeFlags = clamped.layers.map((layer) => canvas.getNodeOf(layer[0]) === layer[0]);
            if (!nodeFlags.every(Boolean) && !nodeFlags.every((v) => !v)) return;
            applyTransform(canvas, clamped);
            if (nodeFlags.every(Boolean)) {
              latest.current.onNodeRects?.(
                clamped.layers.flatMap((layer, i) => {
                  const key = instanceKeyOf(canvas, layer[0]);
                  return key && clamped.to[i] ? [{ key, rect: clamped.to[i] }] : [];
                }),
                clamped.phase,
              );
            } else {
              // 親が flex で縮小・中央寄せするため、style だけでは実測矩形がクランプ結果に
              // 届かない。ずれた分を translate に足して、狙った矩形へ確実に合わせる。
              clamped.layers.forEach((layer, i) => {
                const el = layer[0];
                const want = clamped.to[i];
                if (!(el instanceof HTMLElement) || !want) return;
                if (clamped.kind === 'resize') el.style.flexShrink = '0';
                const now = measureNow(canvas, el);
                if (!now) return;
                const dx = want.x - now.x;
                const dy = want.y - now.y;
                if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
                // translate は 1 成分（"16px"）で書かれることもあるので、両成分を別々に読む。
                const m = /^\s*(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?/.exec(el.style.translate);
                const tx = m ? parseFloat(m[1]) : 0;
                const ty = m && m[2] !== undefined ? parseFloat(m[2]) : 0;
                el.style.translate = `${tx + dx}px ${ty + dy}px`;
              });
              if (clamped.phase === 'end') latest.current.onEdits?.(collectEdits(canvas, clamped));
            }
          },
        }
      : {
          pick: pickComponents,
          trigger: 'shift-click',
          hover: true,
          marquee: false,
          labels: true,
          label: labelComponent,
          onChange: handleSelection,
        },
  );

  useEffect(() => {
    onApi({ set, clear });
    return () => onApi(null);
  }, [set, clear, onApi]);

  useEffect(() => {
    if (!onDrill || edit) return;
    // HTML-in-Canvas は click を転送するが dblclick を合成しないため、
    // 同一要素への 450ms 以内の再クリックをダブルクリックとして扱う。
    // glisse 内部はネストした CanvasNode 層を持たないので、フレーム内の
    // 実 DOM 要素を drill のターゲットにする。
    // 編集モードではエディタ自身の drill に任せ、ここでは拾わない。
    let last: { t: number; target: Element } | null = null;
    const onClick = (e: MouseEvent) => {
      const t = e.target;
      if (!(t instanceof Element) || !t.closest('.sc-frame')) return;
      const now = performance.now();
      if (last && now - last.t < 450 && last.target === t) {
        last = null;
        onDrill(t);
        return;
      }
      last = { t: now, target: t };
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [onDrill, edit]);

  // 選択中のセルをもう一度クリックしたら、その位置で dblclick 相当のドリルを起こす。
  useEffect(() => {
    if (!edit || !canvas) return;
    const surface = canvas.surface;
    let down: { x: number; y: number; node: Element } | null = null;
    // エディタは pointerdown の時点で選択を確定するため、このジェスチャ前の
    // 選択を window キャプチャ（surface より先）で控える。これがないと
    // 初回クリックの pointerdown 直後から「選択済み→再クリック」と誤認する。
    let selectedBefore: Element | null = null;
    const onWindowDown = (e: PointerEvent) => {
      selectedBefore = e.button === 0 && !e.shiftKey ? (selectionRef.current[0]?.[0] ?? null) : null;
    };
    const onDown = (e: PointerEvent) => {
      down = null;
      if (e.button !== 0 || e.shiftKey) {
        selectedBefore = null;
        return;
      }
      const before = selectedBefore;
      selectedBefore = null;
      if (!before || canvas.getNodeOf(before) !== before) return;
      // フレームのラベルや余白にはドリル先が無いので、content の内側だけを再クリック扱いにする。
      // ヒットテストは pointer-events の影響を受けるため、矩形で判定する。
      const content = before.querySelector('.sc-frame-content');
      const rect = content instanceof HTMLElement ? canvas.getElementRect(content) : null;
      if (!rect) return;
      const s = canvas.surface.getBoundingClientRect();
      const p = canvas.screenToWorld({ x: e.clientX - s.left, y: e.clientY - s.top });
      if (p.x < rect.x || p.y < rect.y || p.x > rect.x + rect.width || p.y > rect.y + rect.height) return;
      down = { x: e.clientX, y: e.clientY, node: before };
    };
    const onUp = (e: PointerEvent) => {
      const pressed = down;
      down = null;
      if (!pressed) return;
      if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > CLICK_SLOP) return;
      if (selectionRef.current[0]?.[0] !== pressed.node) return;
      // 実 dblclick が先にドリルしていた場合は何もしない。
      setTimeout(() => {
        if (selectionRef.current[0]?.[0] !== pressed.node) return;
        surface.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: e.clientX, clientY: e.clientY, button: 0 }));
      }, 0);
    };
    surface.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerdown', onWindowDown, true);
    window.addEventListener('pointerup', onUp);
    return () => {
      surface.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerdown', onWindowDown, true);
      window.removeEventListener('pointerup', onUp);
    };
  }, [edit, canvas]);

  // 編集モードでは空白の素ドラッグを範囲選択に使う。gpucanvas 本体は surface 上の
  // 素ドラッグをカメラ移動に使うため、空白から始まった分だけ window キャプチャで
  // 伝播を止め、パンとエディタ側のクリック処理を起こさない。Shift ドラッグは
  // エディタ既定のボックスに任せる（Shift 中は本体側のパンも止まる）。
  const setRef = useRef(set);
  setRef.current = set;
  const clearRef = useRef(clear);
  clearRef.current = clear;

  // useEditor の再束縛後に set() で戻した選択はドリルのスコープを持たない。スコープが無いと
  // 内容の上を押したときにエディタがチェーン先頭のセルを選び直すため、セルを選び直してから
  // dblclick で 1 段ずつ掘り直して元の要素へ戻す。
  const repairScope = () => {
    const layers = selectionRef.current;
    const first = layers[0]?.[0];
    const node = first && canvas ? canvas.getNodeOf(first) : null;
    if (!canvas || !first || !node || node === first) return;
    const rect = canvas.getElementRect(first);
    if (!rect) return;
    const s = canvas.surface.getBoundingClientRect();
    const p = canvas.worldToScreen({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    setRef.current([[node]]);
    for (let i = 0; i < 8 && selectionRef.current[0]?.[0] !== first; i += 1) {
      canvas.surface.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: s.left + p.x, clientY: s.top + p.y, button: 0 }));
    }
    if (selectionRef.current[0]?.[0] !== first) setRef.current(layers);
  };

  // useEditor は snap が変わると再束縛し cleanup で選択を空にするため、直後に選択を戻す。
  // useEditor より後ろに宣言し、同一コミットで再束縛の後に走らせる（初回は戻す物が無い）。
  useEffect(() => {
    const changed = prevSnap.current !== snap;
    prevSnap.current = snap;
    const layers = selectionRef.current;
    if (!changed || layers.length === 0) return;
    setRef.current(layers);
    // スコープを 잃うのは内容選択だけ。ハンドル操作はスコープを見ないので、
    // フレーム内を次に押した時点で掘り直す（repairScope）。
    scopeLostRef.current = layers.some((layer) => canvas?.getNodeOf(layer[0]) !== layer[0]);
  }, [snap, canvas]);

  // Space を押している間だけ左ドラッグをカメラ移動に回す。入力欄では Space を奪わない。
  useEffect(() => {
    if (!edit) return;
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== ' ' || isTyping(e.target)) return;
      spaceRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || isTyping(e.target)) return;
      spaceRef.current = false;
    };
    const onBlur = () => {
      spaceRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      spaceRef.current = false;
    };
  }, [edit]);

  useEffect(() => {
    if (!edit || !canvas) return;
    const surface = canvas.surface;
    let start: { x: number; y: number } | null = null;
    let box: ReturnType<typeof createMarquee> | null = null;
    let pan: { x: number; y: number; cam: Camera } | null = null;
    const point = (e: PointerEvent) => {
      const r = surface.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      start = null;
      // 中ボタンはノードやハンドル上からでもカメラ移動にする（gpucanvas 本体は
      // 空白でしかパンしないため、編集モードではここで一律に受ける）。
      if (e.button === 1 && e.target instanceof Element && surface.contains(e.target)) {
        e.stopPropagation();
        e.preventDefault();
        pan = { ...point(e), cam: canvas.getCamera() };
        return;
      }
      // スナップ切替でスコープを 잃った内容選択は、その内容の上を押す前に掘り直す。
      if (scopeLostRef.current && e.button === 0 && e.target instanceof Element && surface.contains(e.target) && !e.target.closest('[data-gpucanvas-handle]')) {
        const first = selectionRef.current[0]?.[0];
        const rect = first ? canvas.getElementRect(first) : null;
        const s = surface.getBoundingClientRect();
        const w = canvas.screenToWorld({ x: e.clientX - s.left, y: e.clientY - s.top });
        if (rect && w.x >= rect.x && w.y >= rect.y && w.x <= rect.x + rect.width && w.y <= rect.y + rect.height) {
          scopeLostRef.current = false;
          repairScope();
        }
      }
      // Space 中は surface 上の左ドラッグをカメラ移動にし、範囲選択もエディタ操作も始めない。
      if (spaceRef.current && e.button === 0 && e.target instanceof Element && surface.contains(e.target)) {
        e.stopPropagation();
        // Space の keyup がフォーカス中のボタンを発火しないよう、パン開始時にフォーカスを外す。
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        pan = { ...point(e), cam: canvas.getCamera() };
        return;
      }
      if (e.button !== 0 || e.shiftKey) return;
      // 空白の素ドラッグだけを範囲選択に回す。判定は gpucanvas 本体のカメラ入力と同じ
      // data-gpucanvas-surface で行う（surface は div、その内側の canvas にも属性がある）。
      // ハンドルやノード subtree に落ちた pointerdown を止めるとエディタが操作を取れない。
      if (!(e.target instanceof Element) || !e.target.hasAttribute('data-gpucanvas-surface')) return;
      e.stopPropagation();
      start = point(e);
    };
    const onMove = (e: PointerEvent) => {
      if (pan) {
        // 開始時のカメラを基準に、surface ピクセルの差分をズームで割ってワールド移動にする。
        const p = point(e);
        const { cam } = pan;
        canvas.setCamera({ x: cam.x - (p.x - pan.x) / cam.zoom, y: cam.y - (p.y - pan.y) / cam.zoom, zoom: cam.zoom });
        return;
      }
      if (!start) return;
      const p = point(e);
      if (!box) {
        if (Math.hypot(p.x - start.x, p.y - start.y) <= CLICK_SLOP) return;
        box = createMarquee(canvas);
      }
      const world = box.update(start, p);
      const nodes = canvas
        .getNodesIn(world)
        .filter((node) => node.querySelector('[data-sc-key]'))
        .map((node): Layer => [node]);
      setRef.current(nodes);
    };
    const onUp = () => {
      pan = null;
      if (box) {
        box.hide();
        box.remove();
        box = null;
      } else if (start) {
        // 空白クリックは選択解除（pointerdown を止めているためエディタ任せにできない）。
        clearRef.current();
      }
      start = null;
    };
    // 中クリックの自動スクロールとフォーカス移動を止める（pointerdown の preventDefault では効かない）。
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1 && e.target instanceof Element && surface.contains(e.target)) e.preventDefault();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      box?.remove();
    };
  }, [edit, canvas]);

  return null;
}
