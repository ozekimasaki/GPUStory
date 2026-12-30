import { loadEnv } from 'vite';
import type { PageCapabilities, ServerCapabilityState } from '../src/core/protocol';
import type { SnapshotRecord } from '../src/export/snapshot';

export interface WorkspaceFlags extends ServerCapabilityState {
  /** プロジェクトルートからの相対パス。 */
  roots: string[];
  exportDir: string;
  origins: string[];
  /** JSON story の fetch / navigate が接続してよい外部 origin。 */
  fetchOrigins: string[];
  /** eval_page の実行方式。worker は Blob Worker で実行して timeout 時に即 kill する。 */
  evalPageMode: 'dom' | 'worker';
  audit: boolean;
}

export interface WorkspaceState {
  root: string;
  mode: string;
  flags: WorkspaceFlags;
  pageCaps: PageCapabilities | null;
  /** story ごとの computed style スナップショット（メモリ + 任意のディスク）。 */
  snapshots: {
    byStory: Map<string, Map<string, SnapshotRecord>>;
    loaded: Set<string>;
  };
}

const DEFAULT_ROOTS = ['src/stories/generated', 'src/components/generated', 'out'];

function on(value: string | undefined): boolean {
  return value === '1' || value === 'true' || value === 'yes';
}

function csv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** dev サーバーの環境変数から opt-in フラグを読む。既定はすべて無効。 */
export function readWorkspaceFlags(root: string, mode: string): WorkspaceFlags {
  const env = loadEnv(mode, root, 'STORYCANVAS_');
  return {
    write: on(env.STORYCANVAS_ALLOW_WRITE),
    scaffold: on(env.STORYCANVAS_ALLOW_SCAFFOLD),
    codeGen: on(env.STORYCANVAS_ALLOW_CODE_GEN),
    evalPage: on(env.STORYCANVAS_ALLOW_EVAL_PAGE),
    evalNode: on(env.STORYCANVAS_ALLOW_EVAL_NODE),
    roots: csv(env.STORYCANVAS_WRITE_ROOTS).length ? csv(env.STORYCANVAS_WRITE_ROOTS) : [...DEFAULT_ROOTS],
    exportDir: env.STORYCANVAS_EXPORT_DIR?.trim() || 'out/exports',
    origins: csv(env.STORYCANVAS_ALLOW_ORIGINS).length
      ? csv(env.STORYCANVAS_ALLOW_ORIGINS)
      : ['http://localhost:5174', 'http://127.0.0.1:5174'],
    fetchOrigins: csv(env.STORYCANVAS_FETCH_ORIGINS),
    evalPageMode: env.STORYCANVAS_EVAL_PAGE_MODE === 'dom' ? 'dom' : 'worker',
    audit: on(env.STORYCANVAS_AUDIT),
  };
}

export function defaultWorkspaceState(): WorkspaceState {
  return {
    root: process.cwd(),
    mode: 'development',
    flags: {
      write: false,
      scaffold: false,
      codeGen: false,
      evalPage: false,
      evalNode: false,
      roots: [...DEFAULT_ROOTS],
      exportDir: 'out/exports',
      origins: ['http://localhost:5174', 'http://127.0.0.1:5174'],
      fetchOrigins: [],
      evalPageMode: 'worker',
      audit: false,
    },
    pageCaps: null,
    snapshots: { byStory: new Map(), loaded: new Set() },
  };
}
