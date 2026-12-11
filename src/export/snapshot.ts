/**
 * live export の computed style ツリーを保存・検証する。
 *
 * 保存したツリーは server 側の static export で再利用する。CSS を Node で
 * 再計算するのではなく、描画済み DOM から測った値をそのまま返すためのもの。
 * fingerprint が一致しないスナップショットは使わない（古い見た目を黙って
 * 返さない）。
 */
import { createHash } from 'node:crypto';
import { isStoryId } from './storyId.ts';
import type { ExportModel, ExportNode, ExportPropSpec, ExportVariant, JsonValue } from './types';

export const SNAPSHOT_SCHEMA = 1;

/** 上限は「保存を拒否する」ためだけに使い、切り詰めはしない。 */
export const SNAPSHOT_LIMITS = {
  variantBytes: 256 * 1024,
  storyBytes: 2 * 1024 * 1024,
  totalBytes: 32 * 1024 * 1024,
  maxNodes: 20_000,
  maxDepth: 64,
  maxText: 200_000,
  maxAttrValue: 200_000,
  maxJsonDepth: 24,
} as const;

export interface SnapshotAxes {
  theme: string;
  width: number;
  locale: string;
}

export interface SnapshotViewport {
  width: number;
  height: number;
  dpr: number;
}

export interface SnapshotEnvironment {
  uaMajor: string;
  viewport: SnapshotViewport;
}

export interface SnapshotStoryMeta {
  title: string;
  componentName: string;
  description?: string;
  tags: string[];
  height: number;
  props: ExportPropSpec[];
  axes: { themes: string[]; widths: number[]; locales: string[] };
  notes: string[];
  capturedAt: string;
  source?: string;
}

export interface SnapshotVariant {
  id: string;
  label: string;
  args: Record<string, JsonValue>;
  tags: string[];
  height?: number;
  animated?: boolean;
  axes: SnapshotAxes | null;
  tree: ExportNode | null;
  note?: string;
}

export interface SnapshotRecord {
  schema: number;
  storyId: string;
  key: string;
  fingerprint: string;
  capturedAt: string;
  sourcePath?: string;
  variantIndex: number;
  axes: SnapshotAxes;
  environment: SnapshotEnvironment;
  variant: SnapshotVariant;
  story: SnapshotStoryMeta;
}

export interface SnapshotFingerprintInput {
  schema: number;
  storyId: string;
  sourceHash: string;
  cssHash: string;
  glisseVersion: string;
  capturePropsHash: string;
  environment: SnapshotEnvironment;
  axes: SnapshotAxes;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** fingerprint は「保存時と同じ入力か」だけを判定する。時刻は含めない。 */
export function fingerprintOf(input: SnapshotFingerprintInput): string {
  return sha256(
    JSON.stringify({
      schema: input.schema,
      storyId: input.storyId,
      sourceHash: input.sourceHash,
      cssHash: input.cssHash,
      glisseVersion: input.glisseVersion,
      capturePropsHash: input.capturePropsHash,
      environment: {
        uaMajor: input.environment.uaMajor,
        viewport: {
          width: input.environment.viewport.width,
          height: input.environment.viewport.height,
          dpr: input.environment.viewport.dpr,
        },
      },
      axes: { theme: input.axes.theme, width: input.axes.width, locale: input.axes.locale },
    }),
  );
}

function safeSegment(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const safe = trimmed.replace(/[^A-Za-z0-9._-]/g, '_');
  return safe.slice(0, 64) || fallback;
}

/** ファイル名と同一性に使う。軸を変えると別 key になる。 */
export function snapshotKey(axes: SnapshotAxes, variantId: string): string {
  return [
    safeSegment(variantId, 'variant'),
    safeSegment(axes.theme, 'theme'),
    String(Math.max(0, Math.round(axes.width))),
    safeSegment(axes.locale, 'locale'),
  ].join('__');
}

export function snapshotBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
}

function normalizeJson(value: unknown, depth = 0): JsonValue | undefined {
  if (depth > SNAPSHOT_LIMITS.maxJsonDepth) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.length <= SNAPSHOT_LIMITS.maxAttrValue ? value : undefined;
  if (Array.isArray(value)) {
    const out: JsonValue[] = [];
    for (const item of value) {
      const normalized = normalizeJson(item, depth + 1);
      if (normalized === undefined) return undefined;
      out.push(normalized);
    }
    return out;
  }
  if (isRecord(value)) {
    const out: Record<string, JsonValue> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key.length > 128) return undefined;
      const normalized = normalizeJson(item, depth + 1);
      if (normalized === undefined) return undefined;
      out[key] = normalized;
    }
    return out;
  }
  return undefined;
}

function normalizeArgs(value: unknown): Record<string, JsonValue> | null {
  if (!isRecord(value)) return null;
  const out: Record<string, JsonValue> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key.length > 128) return null;
    const normalized = normalizeJson(item);
    if (normalized === undefined) return null;
    out[key] = normalized;
  }
  return out;
}

function normalizeStringRecord(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key.length > 128 || typeof item !== 'string' || item.length > SNAPSHOT_LIMITS.maxAttrValue) return null;
    out[key] = item;
  }
  return out;
}

export interface NormalizedTree {
  tree: ExportNode;
  nodes: number;
}

/** ページ由来の JSON を ExportNode の形へ正規化する。上限超過は null（切り詰めない）。 */
export function normalizeTree(value: unknown): NormalizedTree | null {
  let nodes = 0;
  const visit = (raw: unknown, depth: number): ExportNode | null => {
    if (depth > SNAPSHOT_LIMITS.maxDepth || !isRecord(raw)) return null;
    nodes += 1;
    if (nodes > SNAPSHOT_LIMITS.maxNodes) return null;
    const tag = typeof raw.tag === 'string' ? raw.tag.trim() : '';
    if (!tag || tag.length > 64 || !/^(#text|[A-Za-z][A-Za-z0-9:._-]*)$/.test(tag)) return null;
    const attrs = normalizeStringRecord(raw.attrs);
    if (!attrs) return null;
    const styles = normalizeStringRecord(raw.styles);
    if (!styles) return null;
    const text = raw.text === undefined ? undefined : raw.text;
    if (text !== undefined && (typeof text !== 'string' || text.length > SNAPSHOT_LIMITS.maxText)) return null;
    if (raw.children !== undefined && !Array.isArray(raw.children)) return null;
    const children: ExportNode[] = [];
    for (const child of (raw.children ?? []) as unknown[]) {
      const normalized = visit(child, depth + 1);
      if (!normalized) return null;
      children.push(normalized);
    }
    const node: ExportNode = { tag, attrs, styles, children };
    if (text !== undefined) node.text = text;
    if (raw.svg === true) node.svg = true;
    if (typeof raw.note === 'string' && raw.note.length <= 1_000) node.note = raw.note;
    return node;
  };
  const tree = visit(value, 0);
  return tree ? { tree, nodes } : null;
}

function normalizeAxes(value: unknown): SnapshotAxes | null {
  if (!isRecord(value)) return null;
  if (typeof value.theme !== 'string' || value.theme.length > 64) return null;
  if (!finite(value.width) || value.width < 0 || value.width > 100_000) return null;
  if (typeof value.locale !== 'string' || value.locale.length > 128) return null;
  return { theme: value.theme, width: value.width, locale: value.locale };
}

function normalizeEnvironment(value: unknown): SnapshotEnvironment | null {
  if (!isRecord(value) || typeof value.uaMajor !== 'string' || value.uaMajor.length > 32) return null;
  const viewport = value.viewport;
  if (!isRecord(viewport)) return null;
  if (!finite(viewport.width) || !finite(viewport.height) || !finite(viewport.dpr)) return null;
  if (viewport.width < 0 || viewport.height < 0 || viewport.dpr <= 0 || viewport.dpr > 10) return null;
  return {
    uaMajor: value.uaMajor,
    viewport: { width: viewport.width, height: viewport.height, dpr: viewport.dpr },
  };
}

function normalizePropSpec(value: unknown): ExportPropSpec | null {
  if (!isRecord(value)) return null;
  if (typeof value.name !== 'string' || value.name.length > 128) return null;
  const type = value.type;
  if (
    type !== 'string' &&
    type !== 'number' &&
    type !== 'boolean' &&
    type !== 'null' &&
    type !== 'array' &&
    type !== 'object' &&
    type !== 'unknown'
  ) {
    return null;
  }
  if (!Array.isArray(value.values)) return null;
  const values: JsonValue[] = [];
  for (const item of value.values) {
    const normalized = normalizeJson(item);
    if (normalized === undefined) return null;
    values.push(normalized);
  }
  return { name: value.name, type, values };
}

function normalizeStoryMeta(value: unknown): SnapshotStoryMeta | null {
  if (!isRecord(value)) return null;
  const title = typeof value.title === 'string' ? value.title : '';
  const componentName = typeof value.componentName === 'string' ? value.componentName : '';
  if (!title || title.length > 200 || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(componentName)) return null;
  if (!finite(value.height) || value.height < 0 || value.height > 100_000) return null;
  const tags = Array.isArray(value.tags) ? value.tags.filter((t): t is string => typeof t === 'string' && t.length <= 128) : [];
  const notes = Array.isArray(value.notes) ? value.notes.filter((n): n is string => typeof n === 'string' && n.length <= 2_000) : [];
  if (!Array.isArray(value.props)) return null;
  const props: ExportPropSpec[] = [];
  for (const raw of value.props) {
    const prop = normalizePropSpec(raw);
    if (!prop) return null;
    props.push(prop);
  }
  const axes = value.axes;
  if (!isRecord(axes)) return null;
  const themes = Array.isArray(axes.themes) ? axes.themes.filter((v): v is string => typeof v === 'string' && v.length <= 64) : [];
  const widths = Array.isArray(axes.widths) ? axes.widths.filter((v): v is number => finite(v) && v >= 0 && v <= 100_000) : [];
  const locales = Array.isArray(axes.locales) ? axes.locales.filter((v): v is string => typeof v === 'string' && v.length <= 128) : [];
  if (typeof value.capturedAt !== 'string' || value.capturedAt.length > 64) return null;
  return {
    title,
    componentName,
    ...(typeof value.description === 'string' && value.description.length <= 10_000
      ? { description: value.description }
      : {}),
    tags,
    height: value.height,
    props,
    axes: { themes, widths, locales },
    notes,
    capturedAt: value.capturedAt,
    ...(typeof value.source === 'string' && value.source.length <= 1_024 ? { source: value.source } : {}),
  };
}

function normalizeVariant(value: unknown): SnapshotVariant | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id || value.id.length > 128) return null;
  if (typeof value.label !== 'string' || value.label.length > 256) return null;
  const args = normalizeArgs(value.args);
  if (!args) return null;
  const tags = Array.isArray(value.tags) ? value.tags.filter((t): t is string => typeof t === 'string' && t.length <= 128) : [];
  const axes = value.axes === null ? null : normalizeAxes(value.axes);
  if (value.axes !== null && !axes) return null;
  let tree: ExportNode | null = null;
  if (value.tree !== null && value.tree !== undefined) {
    const normalized = normalizeTree(value.tree);
    if (!normalized) return null;
    tree = normalized.tree;
  }
  const height = value.height === undefined ? undefined : finite(value.height) && value.height >= 0 ? value.height : null;
  if (height === null) return null;
  if (value.animated !== undefined && typeof value.animated !== 'boolean') return null;
  if (value.note !== undefined && (typeof value.note !== 'string' || value.note.length > 2_000)) return null;
  return {
    id: value.id,
    label: value.label,
    args,
    tags,
    ...(height === undefined ? {} : { height }),
    ...(value.animated === undefined ? {} : { animated: value.animated }),
    axes,
    tree,
    ...(typeof value.note === 'string' ? { note: value.note } : {}),
  };
}

/** ディスク・POST の両方で使う。壊れたレコードは null として捨てる。 */
export function normalizeRecord(value: unknown): SnapshotRecord | null {
  if (!isRecord(value)) return null;
  if (value.schema !== SNAPSHOT_SCHEMA) return null;
  if (typeof value.storyId !== 'string' || !isStoryId(value.storyId)) return null;
  const axes = normalizeAxes(value.axes);
  if (!axes) return null;
  const environment = normalizeEnvironment(value.environment);
  if (!environment) return null;
  const variant = normalizeVariant(value.variant);
  if (!variant) return null;
  const story = normalizeStoryMeta(value.story);
  if (!story) return null;
  if (!finite(value.variantIndex) || value.variantIndex < 0 || value.variantIndex > 10_000) return null;
  if (typeof value.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.fingerprint)) return null;
  if (typeof value.capturedAt !== 'string' || value.capturedAt.length > 64) return null;
  if (value.sourcePath !== undefined && (typeof value.sourcePath !== 'string' || value.sourcePath.length > 1_024)) {
    return null;
  }
  const key = snapshotKey(axes, variant.id);
  return {
    schema: SNAPSHOT_SCHEMA,
    storyId: value.storyId,
    key,
    fingerprint: value.fingerprint,
    capturedAt: value.capturedAt,
    ...(typeof value.sourcePath === 'string' ? { sourcePath: value.sourcePath } : {}),
    variantIndex: value.variantIndex,
    axes,
    environment,
    variant,
    story,
  };
}

export interface SnapshotValidation {
  valid: boolean;
  expected: string;
  reason?: 'fingerprint' | 'story';
}

/** 現在のソース / CSS / 依存 / 軸から fingerprint を作り直して比較する。 */
export function validateRecord(
  record: SnapshotRecord,
  expectedInput: Omit<SnapshotFingerprintInput, 'axes' | 'environment' | 'storyId' | 'schema'>,
): SnapshotValidation {
  const expected = fingerprintOf({
    schema: SNAPSHOT_SCHEMA,
    storyId: record.storyId,
    ...expectedInput,
    environment: record.environment,
    axes: record.axes,
  });
  return { valid: expected === record.fingerprint, expected, ...(expected === record.fingerprint ? {} : { reason: 'fingerprint' }) };
}

/** variant ごとに 1 レコードを選び、live と同じ並び・同じ見た目の ExportModel に戻す。 */
export function buildSnapshotExportModel(records: readonly SnapshotRecord[]): ExportModel | null {
  if (records.length === 0) return null;
  const ordered = [...records].sort((a, b) => a.variantIndex - b.variantIndex || a.key.localeCompare(b.key));
  const seen = new Set<string>();
  const picked: SnapshotRecord[] = [];
  for (const record of ordered) {
    if (seen.has(record.variant.id)) continue;
    seen.add(record.variant.id);
    picked.push(record);
  }
  const first = picked[0];
  const story = first.story;
  const variants: ExportVariant[] = picked.map((record) => ({ ...record.variant }));
  return {
    storyId: first.storyId,
    title: story.title,
    componentName: story.componentName,
    ...(story.description === undefined ? {} : { description: story.description }),
    tags: [...story.tags],
    ...(story.source === undefined ? {} : { source: story.source }),
    mode: 'static',
    height: story.height,
    props: story.props.map((prop) => ({ ...prop, values: [...prop.values] })),
    variants,
    axes: {
      themes: [...story.axes.themes],
      widths: [...story.axes.widths],
      locales: [...story.axes.locales],
    },
    notes: [...story.notes],
    capturedAt: story.capturedAt,
  };
}