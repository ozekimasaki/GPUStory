import { useEffect } from 'react';
import { labelComponent, pickComponents, useEditor } from './adapter';
import type { Layer } from './adapter';

export interface EditorApi {
  set(layers: Iterable<Element | Element[]>): void;
  clear(): void;
}

interface EditorBridgeProps {
  onSelection: (layers: Layer[]) => void;
  onApi: (api: EditorApi | null) => void;
  onDrill?: (el: Element) => void;
}

export function EditorBridge({ onSelection, onApi, onDrill }: EditorBridgeProps) {
  const { set, clear } = useEditor({
    pick: pickComponents,
    trigger: 'shift-click',
    hover: true,
    marquee: false,
    labels: true,
    label: labelComponent,
    onChange: onSelection,
  });

  useEffect(() => {
    onApi({ set, clear });
    return () => onApi(null);
  }, [set, clear, onApi]);

  useEffect(() => {
    if (!onDrill) return;
    // HTML-in-Canvas は click を転送するが dblclick を合成しないため、
    // 同一要素への 450ms 以内の再クリックをダブルクリックとして扱う。
    // glisse 内部はネストした CanvasNode 層を持たないので、フレーム内の
    // 実 DOM 要素を drill のターゲットにする。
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
  }, [onDrill]);

  return null;
}
