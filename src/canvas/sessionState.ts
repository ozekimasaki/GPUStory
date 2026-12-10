/**
 * full reload 後の UI 状態（選択・セル編集・フィルタ）を sessionStorage へ退避する。
 *
 * 復元条件は「同じプロジェクト（origin + pathname）」「同じ story 集合」
 * 「q / tags を除く URL シグネチャが同じ」。別の検証 URL（例: vrt / bench）へ
 * 前回のフィルタを持ち込まないための最後の条件で、満たさない場合は捨てる。
 * 壊れた JSON・型違い・集合違いも null（例外は投げない）。
 */
import type { NodeEdit } from './edits';

export const SESSION_STATE_KEY = 'storycanvas.session.v2';
export const SESSION_STATE_VERSION = 2;

export interface SessionSnapshot {
  v: number;
  project: string;
  /** q / tags を除いた URL シグネチャ（mode / vrt / n など）。 */
  view: Record<string, string>;
  stories: string[];
  query: string;
  tags: string[];
  /** 選択セルの `data-sc-key`（選択順）。 */
  selection: string[];
  nodeEdits: Record<string, NodeEdit>;
}

export function projectId(loc: Pick<Location, 'origin' | 'pathname'> = location): string {
  return `${loc.origin}${loc.pathname}`;
}

/** フィルタ自身（q / tags）を除いた URL パラメータ。復元先の画面種別を表す。 */
export function viewSignature(loc: Pick<Location, 'search'> = location): Record<string, string> {
  const out: Record<string, string> = {};
  const params = new URLSearchParams(loc.search);
  for (const key of [...new Set(params.keys())].sort()) {
    if (key === 'q' || key === 'tags') continue;
    out[key] = params.get(key) ?? '';
  }
  return out;
}

function sameView(a: unknown, b: Record<string, string>): boolean {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false;
  const ka = Object.keys(a as Record<string, unknown>).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === b[k]);
}

export function sortedStoryIds(ids: readonly string[]): string[] {
  return [...ids].sort();
}

function isRect(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return ['x', 'y', 'width', 'height'].every((k) => typeof r[k] === 'number' && Number.isFinite(r[k]));
}

function isNodeEdits(value: unknown): value is Record<string, NodeEdit> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (edit) => !!edit && typeof edit === 'object' && isRect((edit as { rect?: unknown }).rect),
  );
}

/** 復元してよいスナップショットか。条件を満たさなければ null。 */
export function parseSessionSnapshot(
  raw: string | null | undefined,
  expectedStories: readonly string[],
  expectedProject: string,
  expectedView: Record<string, string>,
): SessionSnapshot | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const snap = value as Record<string, unknown>;
  if (snap.v !== SESSION_STATE_VERSION) return null;
  if (typeof snap.project !== 'string' || snap.project !== expectedProject) return null;
  if (!sameView(snap.view, expectedView)) return null;
  if (!Array.isArray(snap.stories) || !snap.stories.every((s) => typeof s === 'string')) return null;
  const want = sortedStoryIds(expectedStories);
  const got = sortedStoryIds(snap.stories as string[]);
  if (want.length !== got.length || want.some((id, i) => id !== got[i])) return null;
  if (typeof snap.query !== 'string') return null;
  if (!Array.isArray(snap.tags) || !snap.tags.every((t) => typeof t === 'string')) return null;
  if (!Array.isArray(snap.selection) || !snap.selection.every((s) => typeof s === 'string')) return null;
  if (!isNodeEdits(snap.nodeEdits)) return null;
  return {
    v: SESSION_STATE_VERSION,
    project: snap.project,
    view: expectedView,
    stories: got,
    query: snap.query,
    tags: snap.tags as string[],
    selection: snap.selection as string[],
    nodeEdits: snap.nodeEdits,
  };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function loadSessionSnapshot(
  stories: readonly string[],
  view: Record<string, string>,
  storage: StorageLike | null = defaultStorage(),
  project = projectId(),
): SessionSnapshot | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(SESSION_STATE_KEY);
  } catch {
    return null;
  }
  const snapshot = parseSessionSnapshot(raw, stories, project, view);
  if (!snapshot && raw) {
    try {
      storage.removeItem(SESSION_STATE_KEY);
    } catch {
      // 消せなくても復元しないだけ。
    }
  }
  return snapshot;
}

export function saveSessionSnapshot(snapshot: SessionSnapshot, storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(SESSION_STATE_KEY, JSON.stringify(snapshot));
  } catch {
    // 容量超過・プライベートモードでは保存しない（UI は止めない）。
  }
}

export function clearSessionSnapshot(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_STATE_KEY);
  } catch {
    // なし
  }
}
