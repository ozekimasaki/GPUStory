import type {
  ArgTypes,
  GlobalType,
  GlobalTypes,
  StoryDecorator,
  StoryGlobals,
  StoryLifecycleHook,
  StoryLoader,
  StoryParameters,
  StoryPlayFunction,
} from './types';
import { deepMerge, isPlainObject, mergeArgTypes, mergeRecords } from './parameters.ts';
import { normalizeArgTypes } from './argTypes.ts';

export interface PreviewAnnotations {
  args?: Record<string, unknown>;
  argTypes?: ArgTypes;
  parameters?: StoryParameters;
  decorators?: readonly StoryDecorator[];
  globals?: StoryGlobals;
  globalTypes?: GlobalTypes;
  initialGlobals?: StoryGlobals;
  loaders?: readonly StoryLoader[];
  play?: StoryPlayFunction;
  beforeEach?: readonly StoryLifecycleHook[];
  afterEach?: readonly StoryLifecycleHook[];
  tags?: readonly string[];
  /** StoryCanvas 独自の読み込み結果や、未対応の preview フィールドを保持する。 */
  extra?: Record<string, unknown>;
}

export const EMPTY_PREVIEW: PreviewAnnotations = Object.freeze({
  decorators: Object.freeze([]) as readonly StoryDecorator[],
  loaders: Object.freeze([]) as readonly StoryLoader[],
  beforeEach: Object.freeze([]) as readonly StoryLifecycleHook[],
  afterEach: Object.freeze([]) as readonly StoryLifecycleHook[],
  tags: Object.freeze([]) as readonly string[],
});

function functionsOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((v) => typeof v === 'function') as T[]) : [];
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function normalizeGlobalTypes(value: unknown): GlobalTypes {
  const out: GlobalTypes = {};
  if (!isPlainObject(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!isPlainObject(raw)) continue;
    out[key] = raw as GlobalType;
  }
  return out;
}

function normalizedOne(value: unknown): PreviewAnnotations {
  if (!isPlainObject(value)) return {};
  const out: PreviewAnnotations = {};
  if (isPlainObject(value.args)) out.args = mergeRecords(value.args);
  if (isPlainObject(value.argTypes)) out.argTypes = normalizeArgTypes(value.argTypes);
  if (isPlainObject(value.parameters)) out.parameters = deepMerge(value.parameters as StoryParameters);
  if (value.decorators !== undefined) out.decorators = functionsOf<StoryDecorator>(value.decorators);
  if (isPlainObject(value.globals)) out.globals = mergeRecords(value.globals);
  if (isPlainObject(value.globalTypes)) out.globalTypes = normalizeGlobalTypes(value.globalTypes);
  if (isPlainObject(value.initialGlobals)) out.initialGlobals = mergeRecords(value.initialGlobals);
  if (value.loaders !== undefined) out.loaders = functionsOf<StoryLoader>(value.loaders);
  if (typeof value.play === 'function') out.play = value.play as StoryPlayFunction;
  if (value.beforeEach !== undefined) out.beforeEach = functionsOf<StoryLifecycleHook>(value.beforeEach);
  if (value.afterEach !== undefined) out.afterEach = functionsOf<StoryLifecycleHook>(value.afterEach);
  if (value.tags !== undefined) out.tags = stringsOf(value.tags);
  return out;
}

/** `.storybook/preview` の default export を安全な注釈へ落とす。配列は順に合成する。 */
export function normalizePreview(value: unknown): PreviewAnnotations {
  if (Array.isArray(value)) {
    return value.reduce<PreviewAnnotations>((acc, item) => mergePreviewAnnotations(acc, normalizedOne(item)), {});
  }
  if (isPlainObject(value) && 'default' in value && !('parameters' in value) && !('decorators' in value)) {
    return normalizePreview(value.default);
  }
  return normalizedOne(value);
}

export function mergePreviewAnnotations(
  base: PreviewAnnotations,
  extra: PreviewAnnotations | null | undefined,
): PreviewAnnotations {
  if (!extra) return base;
  return {
    args: mergeRecords(base.args, extra.args),
    argTypes: mergeArgTypes(base.argTypes, extra.argTypes),
    parameters: deepMerge<StoryParameters>(base.parameters, extra.parameters),
    decorators: [...(base.decorators ?? []), ...(extra.decorators ?? [])],
    globals: mergeRecords(base.globals, extra.globals),
    globalTypes: { ...(base.globalTypes ?? {}), ...(extra.globalTypes ?? {}) },
    initialGlobals: mergeRecords(base.initialGlobals, extra.initialGlobals),
    loaders: [...(base.loaders ?? []), ...(extra.loaders ?? [])],
    play: extra.play ?? base.play,
    beforeEach: [...(base.beforeEach ?? []), ...(extra.beforeEach ?? [])],
    afterEach: [...(base.afterEach ?? []), ...(extra.afterEach ?? [])],
    tags: [...(base.tags ?? []), ...(extra.tags ?? [])],
    extra: deepMerge(base.extra, extra.extra),
  };
}
