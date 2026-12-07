import type { GpuCanvas, TransformEvent } from './adapter';

// 編集結果は要素の DOM パス 1 本ぶんで保持する。ストーリーの args には触れず、
// UI 状態として持ち、再マウント後に applyEdits で同じ要素へ戻す。
export interface ElementEdit {
  /** .sc-frame-content からの子インデックス列。 */
  path: number[];
  translate: string;
  width: string;
  height: string;
}

const CONTENT = '.sc-frame-content';

export function contentRootOf(canvas: GpuCanvas, el: Element): Element | null {
  const node = canvas.getNodeOf(el);
  return node?.querySelector(CONTENT) ?? null;
}

export function instanceKeyOf(canvas: GpuCanvas, el: Element): string | null {
  const node = canvas.getNodeOf(el);
  return node?.querySelector('[data-sc-key]')?.getAttribute('data-sc-key') ?? null;
}

export function pathOf(root: Element, el: Element): number[] | null {
  const path: number[] = [];
  let at: Element | null = el;
  while (at && at !== root) {
    const parent: Element | null = at.parentElement;
    if (!parent) return null;
    path.unshift([...parent.children].indexOf(at));
    at = parent;
  }
  return at === root ? path : null;
}

export function collectEdits(canvas: GpuCanvas, event: TransformEvent): { key: string; edit: ElementEdit }[] {
  if (event.phase !== 'end') return [];
  const out: { key: string; edit: ElementEdit }[] = [];
  for (const layer of event.layers) {
    const el = layer[0];
    if (!(el instanceof HTMLElement)) continue;
    if (canvas.getNodeOf(el) === el) continue;
    const key = instanceKeyOf(canvas, el);
    const root = contentRootOf(canvas, el);
    if (!key || !root) continue;
    const path = pathOf(root, el);
    if (!path) continue;
    out.push({ key, edit: { path, translate: el.style.translate, width: el.style.width, height: el.style.height } });
  }
  return out;
}

export function applyEdits(root: Element, edits: readonly ElementEdit[]): void {
  for (const edit of edits) {
    let at: Element | null = root;
    for (const index of edit.path) {
      at = at?.children[index] ?? null;
    }
    if (!(at instanceof HTMLElement)) continue;
    if (edit.translate) at.style.translate = edit.translate;
    if (edit.width) at.style.width = edit.width;
    if (edit.height) at.style.height = edit.height;
  }
}

export function mergeEdits(
  prev: Record<string, ElementEdit[]>,
  incoming: { key: string; edit: ElementEdit }[],
): Record<string, ElementEdit[]> {
  if (!incoming.length) return prev;
  const next = { ...prev };
  for (const { key, edit } of incoming) {
    const list = [...(next[key] ?? [])];
    const sig = edit.path.join('.');
    const at = list.findIndex((e) => e.path.join('.') === sig);
    if (at >= 0) list[at] = edit;
    else list.push(edit);
    next[key] = list;
  }
  return next;
}
