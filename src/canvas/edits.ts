import type { GpuCanvas, Rect, TransformEvent } from './adapter';

// 編集結果は要素の DOM パス 1 本ぶんで保持する。ストーリーの args には触れず、
// UI 状態として持ち、再マウント後に applyEdits で同じ要素へ戻す。
export interface ElementEdit {
  /** .sc-frame-content からの子インデックス列。 */
  path: number[];
  /** 対象要素の構造指紋。DOM 構造が変わったら一致しなくなる。 */
  sig: string;
  translate: string;
  width: string;
  height: string;
}

export interface NodeEdit {
  rect: Rect;
}

export interface EditStore {
  version: number;
  content: Record<string, ElementEdit[]>;
  nodes: Record<string, NodeEdit>;
}

export const EDITS_STORAGE_KEY = 'storycanvas.edits.v2';
const LEGACY_EDITS_STORAGE_KEY = 'storycanvas.edits.v1';
export const EDIT_STORE_VERSION = 2;
export const MIN_EDIT_SIZE = 8;

const CONTENT = '.sc-frame-content';
const BODY = '.sc-frame-body';
const LENGTH = /^\d+(\.\d+)?px$/;
const TRANSLATE = /^-?\d+(\.\d+)?px( -?\d+(\.\d+)?px)?$/;

/** クラスはホバー等で揺れるので使わず、構造だけを見る。 */
export function signatureOf(el: Element): string {
  const kids = [...el.children].slice(0, 4).map((c) => c.tagName.toLowerCase()).join(',');
  return `${el.tagName.toLowerCase()}|${el.children.length}|${kids}|${(el.textContent ?? '').trim().length}`;
}

function isUsable(edit: ElementEdit): boolean {
  if (!Array.isArray(edit.path) || !edit.path.every((p) => Number.isInteger(p) && p >= 0)) return false;
  if (typeof edit.sig !== 'string' || !edit.sig) return false;
  if (typeof edit.translate !== 'string' || typeof edit.width !== 'string' || typeof edit.height !== 'string') return false;
  if (edit.translate && edit.translate !== 'none' && !TRANSLATE.test(edit.translate)) return false;
  if (edit.width && !LENGTH.test(edit.width)) return false;
  if (edit.height && !LENGTH.test(edit.height)) return false;
  return true;
}

export function sameRect(a: Rect, b: Rect, eps = 0.01): boolean {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.width - b.width) < eps && Math.abs(a.height - b.height) < eps;
}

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
    out.push({ key, edit: { path, sig: signatureOf(el), translate: el.style.translate, width: el.style.width, height: el.style.height } });
  }
  return out;
}

/** 適用できた編集だけ返す。指紋が一致しない要素は誤適用になるため捨てる。 */
export function applyEdits(root: Element, edits: readonly ElementEdit[]): ElementEdit[] {
  const applied: ElementEdit[] = [];
  for (const edit of edits) {
    if (!isUsable(edit)) continue;
    let at: Element | null = root;
    for (const index of edit.path) {
      at = at?.children[index] ?? null;
    }
    if (!(at instanceof HTMLElement) || signatureOf(at) !== edit.sig) continue;
    if (edit.translate) at.style.translate = edit.translate;
    if (edit.width) at.style.width = edit.width;
    if (edit.height) {
      at.style.height = edit.height;
      at.style.flexShrink = '0';
    }
    applied.push(edit);
  }
  return applied;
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

// 固定コーナーとグループの比率を保つため、リサイズの変位は全レイヤー共通の係数で縮める。
function scaleToFit(start: number, size: number, toStart: number, toSize: number, boxStart: number, boxSize: number): number {
  const ds = toStart - start;
  const dw = toSize - size;
  let lo = 0;
  let hi = 1;
  const bound = (a: number, c: number): boolean => {
    if (a > 0) lo = Math.max(lo, c / a);
    else if (a < 0) hi = Math.min(hi, c / a);
    else return c <= 0;
    return true;
  };
  const ok = bound(ds, boxStart - start) && bound(-(ds + dw), start + size - boxStart - boxSize) && bound(dw, MIN_EDIT_SIZE - size);
  return ok && lo <= hi ? hi : 0;
}

function clampResize(from: Rect[], to: Rect[], boxes: (Rect | null)[]): Rect[] {
  const targets = to.map((t) => ({
    x: t.width < 0 ? t.x + t.width : t.x,
    y: t.height < 0 ? t.y + t.height : t.y,
    width: Math.abs(t.width),
    height: Math.abs(t.height),
  }));
  let kx = 1;
  let ky = 1;
  for (let i = 0; i < targets.length; i++) {
    const box = boxes[i];
    if (!box) continue;
    const f = from[i];
    const t = targets[i];
    kx = Math.min(kx, scaleToFit(f.x, f.width, t.x, t.width, box.x, box.width));
    ky = Math.min(ky, scaleToFit(f.y, f.height, t.y, t.height, box.y, box.height));
  }
  return targets.map((t, i) => {
    const f = from[i];
    return {
      x: f.x + kx * (t.x - f.x),
      y: f.y + ky * (t.y - f.y),
      width: f.width + kx * (t.width - f.width),
      height: f.height + ky * (t.height - f.height),
    };
  });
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
    return { ...event, to: clampResize(event.from, event.to, event.to.map(() => bounds)) };
  }
  if (isNode.some(Boolean)) return event;
  const boxes = event.layers.map((layer) => bodyRectOf(canvas, layer[0]));
  if (event.kind === 'move') return { ...event, to: clampMove(event.from, event.to, boxes) };
  return { ...event, to: clampResize(event.from, event.to, boxes) };
}

function isRect(value: unknown): value is Rect {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return [r.x, r.y, r.width, r.height].every((v) => typeof v === 'number' && Number.isFinite(v));
}

export function loadEditStore(): EditStore {
  const empty: EditStore = { version: EDIT_STORE_VERSION, content: {}, nodes: {} };
  try {
    // v1 は指紋も base も持たず検証できないため移行せず捨てる（誤適用を防ぐ）。
    localStorage.removeItem(LEGACY_EDITS_STORAGE_KEY);
    const raw = localStorage.getItem(EDITS_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<EditStore>;
    if (parsed.version !== EDIT_STORE_VERSION) return empty;
    const content: Record<string, ElementEdit[]> = {};
    for (const [key, list] of Object.entries(parsed.content ?? {})) {
      if (!Array.isArray(list)) continue;
      const clean = list.filter((e): e is ElementEdit => !!e && typeof e === 'object' && isUsable(e as ElementEdit));
      if (clean.length) content[key] = clean;
    }
    const nodes: Record<string, NodeEdit> = {};
    for (const [key, node] of Object.entries(parsed.nodes ?? {})) {
      const n = node as Partial<NodeEdit> | null;
      if (n && isRect(n.rect)) nodes[key] = { rect: n.rect };
    }
    return { version: EDIT_STORE_VERSION, content, nodes };
  } catch {
    return empty;
  }
}

export function saveEditStore(store: EditStore): void {
  try {
    localStorage.setItem(EDITS_STORAGE_KEY, JSON.stringify({ ...store, version: EDIT_STORE_VERSION }));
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

/**
 * 現在の定義に存在しないキーの編集を捨てる。変更が無ければ同じ store を返す。
 */
export function pruneStore(store: EditStore, keys: ReadonlySet<string>): EditStore {
  let changed = false;
  const content: Record<string, ElementEdit[]> = {};
  for (const [key, list] of Object.entries(store.content)) {
    if (keys.has(key)) content[key] = list;
    else changed = true;
  }
  const nodes: Record<string, NodeEdit> = {};
  for (const [key, edit] of Object.entries(store.nodes)) {
    if (keys.has(key)) nodes[key] = edit;
    else changed = true;
  }
  return changed ? { version: store.version, content, nodes } : store;
}
