import type { GpuCanvas, Rect, TransformEvent } from './adapter';

// 編集結果は要素の DOM パス 1 本ぶんで保持する。ストーリーの args には触れず、
// UI 状態として持ち、再マウント後に applyEdits で同じ要素へ戻す。
export interface ElementEdit {
  /** .sc-frame-content からの子インデックス列。 */
  path: number[];
  translate: string;
  width: string;
  height: string;
}

export interface EditStore {
  content: Record<string, ElementEdit[]>;
  nodes: Record<string, Rect>;
}

export const EDITS_STORAGE_KEY = 'storycanvas.edits.v1';
export const MIN_EDIT_SIZE = 8;

const CONTENT = '.sc-frame-content';
const BODY = '.sc-frame-body';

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

function clampNum(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

function clampRectTo(rect: Rect, box: Rect): Rect {
  const width = Math.min(Math.max(rect.width, MIN_EDIT_SIZE), Math.max(box.width, MIN_EDIT_SIZE));
  const height = Math.min(Math.max(rect.height, MIN_EDIT_SIZE), Math.max(box.height, MIN_EDIT_SIZE));
  const x = clampNum(rect.x, box.x, box.x + box.width - width);
  const y = clampNum(rect.y, box.y, box.y + box.height - height);
  return { x, y, width, height };
}

// 移動はグループを崩さないよう全レイヤー共通の変位を許容範囲の積で決める。
function clampMove(from: Rect[], to: Rect[], boxes: (Rect | null)[]): Rect[] {
  let dxLo = -Infinity;
  let dxHi = Infinity;
  let dyLo = -Infinity;
  let dyHi = Infinity;
  for (let i = 0; i < from.length; i++) {
    const box = boxes[i];
    if (!box || !from[i] || !to[i]) continue;
    const f = from[i];
    if (f.width > box.width) {
      dxLo = Math.max(dxLo, 0);
      dxHi = Math.min(dxHi, 0);
    } else {
      dxLo = Math.max(dxLo, box.x - f.x);
      dxHi = Math.min(dxHi, box.x + box.width - f.x - f.width);
    }
    if (f.height > box.height) {
      dyLo = Math.max(dyLo, 0);
      dyHi = Math.min(dyHi, 0);
    } else {
      dyLo = Math.max(dyLo, box.y - f.y);
      dyHi = Math.min(dyHi, box.y + box.height - f.y - f.height);
    }
  }
  if (dxLo > dxHi) [dxLo, dxHi] = [0, 0];
  if (dyLo > dyHi) [dyLo, dyHi] = [0, 0];
  const wantX = to[0] && from[0] ? to[0].x - from[0].x : 0;
  const wantY = to[0] && from[0] ? to[0].y - from[0].y : 0;
  const dx = clampNum(wantX, dxLo, dxHi);
  const dy = clampNum(wantY, dyLo, dyHi);
  return to.map((rect, i) => ({ ...rect, x: from[i].x + dx, y: from[i].y + dy }));
}

function bodyRectOf(canvas: GpuCanvas, el: Element): Rect | null {
  const node = canvas.getNodeOf(el);
  const body = node?.querySelector(BODY);
  return body instanceof HTMLElement ? canvas.getElementRect(body) : null;
}

/**
 * The editor moves layers to `event.to` freely. Correct it: cells stay inside the canvas
 * bounds and content stays inside its own cell body, both at least MIN_EDIT_SIZE.
 */
export function clampTransform(canvas: GpuCanvas, event: TransformEvent, bounds: Rect): TransformEvent {
  if (event.phase === 'cancel' || event.layers.length === 0) return event;
  const isNode = event.layers.map((layer) => canvas.getNodeOf(layer[0]) === layer[0]);
  if (isNode.every(Boolean)) {
    if (event.kind === 'move') return { ...event, to: clampMove(event.from, event.to, event.to.map(() => bounds)) };
    return { ...event, to: event.to.map((rect) => clampRectTo(rect, bounds)) };
  }
  if (isNode.some(Boolean)) return event;
  const boxes = event.layers.map((layer) => bodyRectOf(canvas, layer[0]));
  if (event.kind === 'move') return { ...event, to: clampMove(event.from, event.to, boxes) };
  // グループのリサイズは各レイヤーを自セルに収める（端で比率が揃わないことがある）。
  return { ...event, to: event.to.map((rect, i) => (boxes[i] ? clampRectTo(rect, boxes[i]!) : rect)) };
}

function isRect(value: unknown): value is Rect {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return [r.x, r.y, r.width, r.height].every((v) => typeof v === 'number' && Number.isFinite(v));
}

export function loadEditStore(): EditStore {
  try {
    const raw = localStorage.getItem(EDITS_STORAGE_KEY);
    if (!raw) return { content: {}, nodes: {} };
    const parsed = JSON.parse(raw) as Partial<EditStore>;
    const content: Record<string, ElementEdit[]> = {};
    for (const [key, list] of Object.entries(parsed.content ?? {})) {
      if (!Array.isArray(list)) continue;
      const clean = list.filter(
        (e): e is ElementEdit =>
          !!e &&
          Array.isArray(e.path) &&
          e.path.every((p) => typeof p === 'number') &&
          typeof e.translate === 'string' &&
          typeof e.width === 'string' &&
          typeof e.height === 'string',
      );
      if (clean.length) content[key] = clean;
    }
    const nodes: Record<string, Rect> = {};
    for (const [key, rect] of Object.entries(parsed.nodes ?? {})) {
      if (isRect(rect)) nodes[key] = rect;
    }
    return { content, nodes };
  } catch {
    return { content: {}, nodes: {} };
  }
}

export function saveEditStore(store: EditStore): void {
  try {
    localStorage.setItem(EDITS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota or privacy mode: edits still work for the session.
  }
}

export function clearEditStore(): void {
  try {
    localStorage.removeItem(EDITS_STORAGE_KEY);
  } catch {
    // ignore
  }
}
