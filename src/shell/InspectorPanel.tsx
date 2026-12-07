import { useMemo } from 'react';
import { X } from 'lucide-react';
import { componentsOf, labelComponent, pickComponents } from '../canvas/adapter';
import type { GpuCanvas, Layer, Rect } from '../canvas/adapter';

export interface InspectorDims {
  world: Rect;
  screen: { width: number; height: number };
  margin: [number, number, number, number];
  padding: [number, number, number, number];
}

interface InspectorPanelProps {
  canvas: GpuCanvas;
  selection: Layer[];
  drillPath: Element[];
  zoom: number;
  keyOfNode: (el: Element) => string | null;
  onSelect: (layer: Layer) => void;
  onDrillTo: (index: number) => void;
  onClear: () => void;
  onClose: () => void;
}

function resolveInner(el: Element): Element {
  if (componentsOf(el).length > 0) return el;
  const frame = el.querySelector('.sc-frame');
  if (!frame) return el;
  const walk = (n: Element): Element | null => {
    if (componentsOf(n).length > 0) return n;
    for (const c of Array.from(n.children)) {
      const found = walk(c);
      if (found) return found;
    }
    return null;
  };
  return walk(frame) ?? el;
}

const px = (v: string) => Math.round(parseFloat(v) || 0);

function crumbLabel(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  const role = el.getAttribute('role');
  const cls = String((el as HTMLElement).className ?? '').split(' ').filter(Boolean)[0];
  const base = el.tagName.toLowerCase() + (cls ? `.${cls.slice(0, 16)}` : '');
  return role ? `${role}:${base}` : base;
}

export function InspectorPanel({
  canvas,
  selection,
  drillPath,
  zoom,
  keyOfNode,
  onSelect,
  onDrillTo,
  onClear,
  onClose,
}: InspectorPanelProps) {
  const model = useMemo(() => {
    const top = selection[0]?.[0];
    const inner = top ? resolveInner(top) : null;
    const target = drillPath[drillPath.length - 1] ?? inner;
    if (!target) return null;
    const layers = pickComponents(inner ?? target);
    const chain = layers.map((l) => labelComponent(l) ?? l[0]?.tagName.toLowerCase() ?? '?');
    const key = keyOfNode(top ?? target);
    const world = canvas.getElementRect(target);
    const cs = getComputedStyle(target);
    const dims: InspectorDims | null = world
      ? {
          world,
          screen: { width: Math.round(world.width * zoom), height: Math.round(world.height * zoom) },
          margin: [px(cs.marginTop), px(cs.marginRight), px(cs.marginBottom), px(cs.marginLeft)],
          padding: [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)],
        }
      : null;
    const crumbs = drillPath.map(crumbLabel);
    return { chain, key, dims, layers, target, crumbs };
  }, [canvas, selection, drillPath, zoom, keyOfNode]);

  return (
    <section
      aria-label="インスペクタ"
      className="fixed bottom-10 right-3 top-14 z-20 flex w-72 flex-col gap-3 overflow-y-auto rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold">Inspector</h2>
        <div className="flex gap-1">
          <button type="button" onClick={onClear} className="rounded px-1.5 py-0.5 hover:bg-[light-dark(#f4f4f5,#27272a)]">
            クリア
          </button>
          <button type="button" aria-label="閉じる" onClick={onClose} className="rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <X size={12} aria-hidden />
          </button>
        </div>
      </div>
      {!model && <p className="text-[light-dark(#71717a,#a1a1aa)]">Shift+クリックでコンポーネントを選択</p>}
      {model && (
        <>
          <nav aria-label="コンポーネント連鎖" className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onDrillTo(-1)}
              className="rounded bg-[light-dark(#f4f4f5,#27272a)] px-1.5 py-0.5 font-mono text-[10px]"
            >
              {model.key ?? 'node'}
            </button>
            {model.crumbs.map((name, i) => (
              <button
                key={`${name}-${i}`}
                type="button"
                onClick={() => onDrillTo(i)}
                aria-current={i === model.crumbs.length - 1 ? 'location' : undefined}
                className="rounded border px-1.5 py-0.5 font-medium hover:bg-[light-dark(#f4f4f5,#27272a)]"
                style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
              >
                {name}
              </button>
            ))}
          </nav>
          {model.chain.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {model.chain.map((name, i) => (
                <button
                  key={`${name}-${i}`}
                  type="button"
                  onClick={() => model.layers[i] && onSelect(model.layers[i])}
                  className="rounded bg-[light-dark(#f4f4f5,#27272a)] px-1.5 py-0.5 text-[10px] text-[light-dark(#52525b,#d4d4d8)] hover:underline"
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {model.dims && (
            <dl className="grid gap-1 font-mono">
              {(
                [
                  ['world', `${model.dims.world.width} × ${model.dims.world.height}`],
                  ['screen', `${model.dims.screen.width} × ${model.dims.screen.height}`],
                  ['margin', model.dims.margin.join(' / ')],
                  ['padding', model.dims.padding.join(' / ')],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-[light-dark(#71717a,#a1a1aa)]">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="text-[10px] text-[light-dark(#71717a,#a1a1aa)]">
            ダブルクリックで要素を drill・Esc で 1 段戻る
          </p>
        </>
      )}
    </section>
  );
}
