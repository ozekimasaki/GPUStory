import { useEffect } from 'react';
import { applyTransform, labelComponent, pickComponents, useEditor, useGpuCanvas } from './adapter';
import type { GpuCanvas, Layer, TransformEvent } from './adapter';
import { collectEdits, type ElementEdit } from './edits';

export interface EditorApi {
  set(layers: Iterable<Element | Element[]>): void;
  clear(): void;
}

interface EditorBridgeProps {
  onSelection: (layers: Layer[]) => void;
  onApi: (api: EditorApi | null) => void;
  onDrill?: (el: Element) => void;
  edit?: boolean;
  onEdits?: (items: { key: string; edit: ElementEdit }[]) => void;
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

function labelContent(layer: Layer): string | null {
  const el = layer[0];
  return el.getAttribute('aria-label') ?? el.getAttribute('role') ?? el.tagName.toLowerCase();
}

export function EditorBridge({ onSelection, onApi, onDrill, edit = false, onEdits }: EditorBridgeProps) {
  const canvas = useGpuCanvas();
  const { set, clear } = useEditor(
    edit
      ? {
          pick: pickContent,
          trigger: 'click',
          hover: true,
          marquee: false,
          labels: true,
          label: labelContent,
          onChange: onSelection,
          onTransform: (event: TransformEvent) => {
            if (!canvas) return;
            // セル（ノード）全体は対象外。コンテンツ要素のときだけ実際に適用する。
            if (!event.layers.some((layer) => canvas.getNodeOf(layer[0]) !== layer[0])) return;
            applyTransform(canvas, event);
            if (event.phase === 'end' && onEdits) onEdits(collectEdits(canvas, event));
          },
        }
      : {
          pick: pickComponents,
          trigger: 'shift-click',
          hover: true,
          marquee: false,
          labels: true,
          label: labelComponent,
          onChange: onSelection,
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

  return null;
}
