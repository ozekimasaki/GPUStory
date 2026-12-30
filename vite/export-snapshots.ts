/**
 * dev サーバー側の export スナップショット置き場。
 *
 * 保存は STORYCANVAS_ALLOW_WRITE=1 のときだけディスクへ。旗が無いときは
 * プロセス内メモリだけで、サーバー終了とともに消える。読み出し時は毎回
 * ソース / CSS / 依存 / 軸の fingerprint を作り直し、一致しないものは捨てる。
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CAPTURE_PROPS } from '../src/export/captureProps.ts';
import {
  SNAPSHOT_LIMITS,
  SNAPSHOT_SCHEMA,
  buildSnapshotExportModel,
  fingerprintOf,
  normalizeRecord,
  snapshotBytes,
  snapshotKey,
  validateRecord,
} from '../src/export/snapshot.ts';
import type { SnapshotEnvironment, SnapshotRecord, SnapshotStoryMeta, SnapshotVariant } from '../src/export/snapshot.ts';
import type { ExportModel } from '../src/export/types.ts';
import type { WorkspaceState } from './flags';
import { isStoryId } from './story-id.ts';
import { assertPrivatePath } from './private-storage.ts';

const SNAPSHOT_REL = 'export-snapshots/v1';

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export interface SnapshotUploadVariant {
  variantIndex: number;
  variant: SnapshotVariant;
}

export interface SnapshotUpload {
  schema: number;
  storyId: string;
  capturedAt: string;
  sourcePath?: string;
  environment: SnapshotEnvironment;
  story: SnapshotStoryMeta;
  variants: SnapshotUploadVariant[];
}

export type SaveSnapshotResult =
  | { ok: true; saved: number; keys: string[]; capturedAt: string; fingerprint: string }
  | { ok: false; reason: 'variant-size' | 'story-size' | 'total-size'; bytes: number; limit: number };

function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function inside(root: string, abs: string): boolean {
  return abs === root || abs.startsWith(root + path.sep);
}

export function snapshotDirectory(state: WorkspaceState, storyId: string): string {
  return assertPrivatePath(state.root, path.join(SNAPSHOT_REL, storyId), 'directory');
}

async function hashFile(abs: string): Promise<string> {
  try {
    return sha256(await fsp.readFile(abs));
  } catch {
    return '';
  }
}

async function hashSource(state: WorkspaceState, sourcePath: string | undefined): Promise<string> {
  if (!sourcePath) return '';
  const cleaned = sourcePath.replace(/\\/g, '/').replace(/^\.\//, '');
  // glob の sourcePath は src/stories 起点（`./generated/x.story.tsx`）。
  // サーバー生成の記録はプロジェクト起点のこともあるため、両方を試す。
  const candidates = [path.resolve(state.root, cleaned), path.resolve(state.root, 'src/stories', cleaned)];
  for (const abs of candidates) {
    if (!inside(state.root, abs)) continue;
    const real = await fsp.realpath(abs).catch(() => null);
    if (!real || !inside(state.root, real)) continue;
    const hash = await hashFile(real);
    if (hash) return hash;
  }
  return '';
}

async function globalHashes(state: WorkspaceState): Promise<{
  cssHash: string;
  glisseVersion: string;
  capturePropsHash: string;
}> {
  const runtimeRoot = fileURLToPath(new URL('../', import.meta.url));
  const cssHash = sha256(JSON.stringify(await Promise.all([
    hashFile(path.join(runtimeRoot, 'src/styles/app.css')),
    hashFile(path.join(state.root, 'src/styles/app.css')),
  ])));
  let glisseVersion = '';
  try {
    const pkg = JSON.parse(await fsp.readFile(path.join(runtimeRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    glisseVersion = pkg.dependencies?.glisse ?? pkg.devDependencies?.glisse ?? '';
  } catch {
    glisseVersion = '';
  }
  return { cssHash, glisseVersion, capturePropsHash: sha256(JSON.stringify(CAPTURE_PROPS)) };
}

async function ensureLoaded(state: WorkspaceState, storyId: string): Promise<void> {
  if (state.snapshots.loaded.has(storyId)) return;
  state.snapshots.loaded.add(storyId);
  const bucket = new Map<string, SnapshotRecord>();
  state.snapshots.byStory.set(storyId, bucket);
  if (!state.flags.write) return;
  const dir = snapshotDirectory(state, storyId);
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    try {
      const file = assertPrivatePath(state.root, path.join(SNAPSHOT_REL, storyId, name), 'file');
      const raw = JSON.parse(await fsp.readFile(file, 'utf8')) as unknown;
      const record = normalizeRecord(raw);
      if (!record || record.storyId !== storyId || record.key !== path.basename(name, '.json')) continue;
      if (snapshotBytes(record) > SNAPSHOT_LIMITS.variantBytes) continue;
      bucket.set(record.key, record);
    } catch {
      // 壊れたファイルは無視する。既存の有効な record を壊さない。
    }
  }
}

async function diskTotalBytes(state: WorkspaceState, exclude: ReadonlySet<string>): Promise<number> {
  let total = 0;
  const walk = async (dir: string): Promise<void> => {
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith('.json') || exclude.has(abs)) continue;
      try {
        total += (await fsp.stat(abs)).size;
      } catch {
        // 消えたファイルは数えない。
      }
    }
  };
  await walk(assertPrivatePath(state.root, SNAPSHOT_REL, 'directory'));
  return total;
}

async function writeRecord(state: WorkspaceState, record: SnapshotRecord): Promise<void> {
  const relativeDir = path.join(SNAPSHOT_REL, record.storyId);
  const dir = assertPrivatePath(state.root, relativeDir, 'directory');
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  assertPrivatePath(state.root, relativeDir, 'directory');
  const abs = assertPrivatePath(state.root, path.join(relativeDir, `${record.key}.json`), 'file');
  const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
  const fd = await fsp.open(
    tmp,
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await fd.writeFile(JSON.stringify(record));
  } finally {
    await fd.close();
  }
  await fsp.rename(tmp, abs);
}

function memoryBytes(state: WorkspaceState, excludeStory?: string): number {
  let total = 0;
  for (const [storyId, bucket] of state.snapshots.byStory) {
    if (storyId === excludeStory) continue;
    for (const record of bucket.values()) total += snapshotBytes(record);
  }
  return total;
}

/** 既存の有効なスナップショットを壊さず、上限超過なら全体を拒否する。 */
export async function saveSnapshots(state: WorkspaceState, storyId: string, records: readonly SnapshotRecord[]): Promise<SaveSnapshotResult> {
  if (!isStoryId(storyId) || records.length === 0) {
    return { ok: false, reason: 'variant-size', bytes: 0, limit: SNAPSHOT_LIMITS.variantBytes };
  }
  for (const record of records) {
    if (record.storyId !== storyId) {
      return { ok: false, reason: 'variant-size', bytes: 0, limit: SNAPSHOT_LIMITS.variantBytes };
    }
    const bytes = snapshotBytes(record);
    if (bytes > SNAPSHOT_LIMITS.variantBytes) {
      return { ok: false, reason: 'variant-size', bytes, limit: SNAPSHOT_LIMITS.variantBytes };
    }
  }
  await ensureLoaded(state, storyId);
  const bucket = state.snapshots.byStory.get(storyId) ?? new Map<string, SnapshotRecord>();
  const next = new Map(bucket);
  for (const record of records) next.set(record.key, record);
  const storyBytes = [...next.values()].reduce((sum, record) => sum + snapshotBytes(record), 0);
  if (storyBytes > SNAPSHOT_LIMITS.storyBytes) {
    return { ok: false, reason: 'story-size', bytes: storyBytes, limit: SNAPSHOT_LIMITS.storyBytes };
  }
  let total: number;
  if (state.flags.write) {
    const dir = snapshotDirectory(state, storyId);
    const replaced = new Set([...next.keys()].map((key) => path.join(dir, `${key}.json`)));
    total = (await diskTotalBytes(state, replaced)) + storyBytes;
  } else {
    total = memoryBytes(state, storyId) + storyBytes;
  }
  if (total > SNAPSHOT_LIMITS.totalBytes) {
    return { ok: false, reason: 'total-size', bytes: total, limit: SNAPSHOT_LIMITS.totalBytes };
  }
  state.snapshots.byStory.set(storyId, next);
  if (state.flags.write) {
    for (const record of records) await writeRecord(state, record);
  }
  const last = records[records.length - 1];
  return {
    ok: true,
    saved: records.length,
    keys: records.map((record) => record.key),
    capturedAt: last.capturedAt,
    fingerprint: last.fingerprint,
  };
}

export interface ValidSnapshots {
  records: SnapshotRecord[];
  invalid: { key: string; reason: string }[];
}

/** 現在のソース・CSS・依存・軸に一致するレコードだけを返す。 */
export async function validSnapshots(state: WorkspaceState, storyId: string): Promise<ValidSnapshots> {
  if (!isStoryId(storyId)) return { records: [], invalid: [{ key: storyId, reason: 'storyId' }] };
  await ensureLoaded(state, storyId);
  const all = [...(state.snapshots.byStory.get(storyId)?.values() ?? [])];
  const globals = await globalHashes(state);
  const sourceHashes = new Map<string, string>();
  const records: SnapshotRecord[] = [];
  const invalid: { key: string; reason: string }[] = [];
  for (const record of all) {
    const cacheKey = record.sourcePath ?? '';
    let sourceHash = sourceHashes.get(cacheKey);
    if (sourceHash === undefined) {
      sourceHash = await hashSource(state, record.sourcePath);
      sourceHashes.set(cacheKey, sourceHash);
    }
    const check = validateRecord(record, { sourceHash, ...globals });
    if (check.valid) records.push(record);
    else invalid.push({ key: record.key, reason: check.reason ?? 'fingerprint' });
  }
  return { records, invalid };
}

/** POST されたスナップショットを、サーバーが計算した fingerprint 付きで正規化する。 */
export async function prepareUpload(
  state: WorkspaceState,
  upload: SnapshotUpload,
): Promise<{ ok: true; records: SnapshotRecord[] } | { ok: false; key: string; reason: string }> {
  if (!isRecord(upload) || upload.schema !== SNAPSHOT_SCHEMA || !isStoryId(String(upload.storyId ?? ''))) {
    return { ok: false, key: '', reason: 'schema' };
  }
  if (!Array.isArray(upload.variants)) return { ok: false, key: '', reason: 'schema' };
  const globals = await globalHashes(state);
  const sourceHash = await hashSource(state, typeof upload.sourcePath === 'string' ? upload.sourcePath : undefined);
  const records: SnapshotRecord[] = [];
  for (const item of upload.variants) {
    if (!isRecord(item) || !isRecord(item.variant)) {
      return { ok: false, key: '', reason: 'validation' };
    }
    const variant = item.variant as unknown as SnapshotVariant;
    const axes = variant.axes;
    if (!axes) continue;
    if (typeof item.variantIndex !== 'number') return { ok: false, key: '', reason: 'validation' };
    const record = normalizeRecord({
      schema: SNAPSHOT_SCHEMA,
      storyId: upload.storyId,
      fingerprint: '0'.repeat(64),
      capturedAt: upload.capturedAt,
      ...(upload.sourcePath ? { sourcePath: upload.sourcePath } : {}),
      variantIndex: item.variantIndex,
      axes,
      environment: upload.environment,
      variant,
      story: upload.story,
    });
    if (!record) return { ok: false, key: snapshotKey(axes, variant.id), reason: 'validation' };
    record.fingerprint = fingerprintOf({
      schema: SNAPSHOT_SCHEMA,
      storyId: upload.storyId,
      sourceHash,
      ...globals,
      environment: record.environment,
      axes: record.axes,
    });
    records.push(record);
  }
  return { ok: true, records };
}

export async function purgeSnapshots(state: WorkspaceState, storyId: string): Promise<string[]> {
  if (!isStoryId(storyId)) return [];
  await ensureLoaded(state, storyId);
  const keys = [...(state.snapshots.byStory.get(storyId)?.keys() ?? [])];
  state.snapshots.byStory.set(storyId, new Map());
  if (state.flags.write) {
    const dir = assertPrivatePath(state.root, path.join(SNAPSHOT_REL, storyId), 'directory');
    await fsp.rm(dir, { recursive: true, force: true });
  }
  return keys;
}

/** 保存済みの valid な record から ExportModel を作る。 */
export function modelFromValid(records: readonly SnapshotRecord[]): ExportModel | null {
  return buildSnapshotExportModel(records);
}

export function snapshotProvenance(records: readonly SnapshotRecord[]): string {
  if (records.length === 0) return '';
  const first = [...records].sort((a, b) => a.variantIndex - b.variantIndex)[0];
  return `snapshot: ${first.capturedAt} の live computed style を再利用（${first.fingerprint.slice(0, 12)}, ${records.length} variant）`;
}