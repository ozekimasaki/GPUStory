import { useEffect, useRef } from 'react';
import { applyTransform, createMarquee, labelComponent, pickComponents, useEditor, useGpuCanvas } from './adapter';
import type { GpuCanvas, Layer, Rect, TransformEvent } from './adapter';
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

function elementAt(canvas: GpuCanvas, clientX: number, clientY: number): Element | null {
  const r = canvas.surface.getBoundingClientRect();
  return canvas.getElementAt(canvas.screenToWorld({ x: clientX - r.left, y: clientY - r.top }));
}

const CLICK_SLOP = 4;

export function EditorBridge({ onSelection, onApi, onDrill, edit = false, snap = true, bounds, onEdits, onNodeRects }: EditorBridgeProps) {
  const canvas = useGpuCanvas();
  const selectionRef = useRef<Layer[]>([]);
  const latest = useRef({ onEdits, onNodeRects, bounds });
  latest.current = { onEdits, onNodeRects, bounds };
  const handleSelection = (layers: Layer[]) => {
    selectionRef.current = layers;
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
            } else if (clamped.phase === 'end') {
              latest.current.onEdits?.(collectEdits(canvas, clamped));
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
      if (e.button !== 0 || e.shiftKey) return;
      const el = elementAt(canvas, e.clientX, e.clientY);
      const node = el ? canvas.getNodeOf(el) : null;
      if (node && selectedBefore === node) down = { x: e.clientX, y: e.clientY, node };
      selectedBefore = null;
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
  useEffect(() => {
    if (!edit || !canvas) return;
    const surface = canvas.surface;
    let start: { x: number; y: number } | null = null;
    let box: ReturnType<typeof createMarquee> | null = null;
    const point = (e: PointerEvent) => {
      const r = surface.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      start = null;
      if (e.button !== 0 || e.shiftKey) return;
      if (!(e.target instanceof Element) || !surface.contains(e.target)) return;
      const el = elementAt(canvas, e.clientX, e.clientY);
      if (el && canvas.getNodeOf(el)) return;
      e.stopPropagation();
      start = point(e);
    };
    const onMove = (e: PointerEvent) => {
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
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      box?.remove();
    };
  }, [edit, canvas]);

  return null;
}
