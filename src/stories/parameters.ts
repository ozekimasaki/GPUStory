import type { ArgTypes, GlobalTypes, StoryGlobals, StoryParameters } from './types';

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN.has(key);
}

/** React element / class instance / Date などは merge 対象にしない。 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return false;
  if ('$$typeof' in (value as Record<string, unknown>)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return [...value];
  if (isPlainObject(value)) return deepMerge(value);
  return value;
}

/**
 * プレーンオブジェクトだけを再帰 merge する。配列・関数・React element は置換。
 * preview < meta < story の parameters 合成に使う。
 */
export function deepMerge<T extends Record<string, unknown>>(...sources: readonly (T | undefined | null)[]): T {
  const out: Record<string, unknown> = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (isForbiddenKey(key)) continue;
      const prev = out[key];
      out[key] = isPlainObject(prev) && isPlainObject(value) ? deepMerge(prev, value) : cloneValue(value);
    }
  }
  return out as T;
}

/** argTypes はキー単位の置換。ネストした control は丸ごと差し替える。 */
export function mergeArgTypes(...sources: readonly (ArgTypes | undefined | null)[]): ArgTypes {
  const out: ArgTypes = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (isForbiddenKey(key)) continue;
      if (value === undefined) continue;
      out[key] = isPlainObject(value) ? (cloneValue(value) as ArgTypes[string]) : (value as ArgTypes[string]);
    }
  }
  return out;
}

/** args / globals はキー単位の浅い合成（Storybook と同じ）。 */
export function mergeRecords<T extends Record<string, unknown>>(
  ...sources: readonly (Record<string, unknown> | undefined | null)[]
): T {
  const out: Record<string, unknown> = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (isForbiddenKey(key)) continue;
      out[key] = value;
    }
  }
  return out as T;
}

export function mergeParameters(
  ...sources: readonly (StoryParameters | undefined | null)[]
): StoryParameters {
  return deepMerge<StoryParameters>(...sources);
}

/** globalTypes の defaultValue（無ければ items[0]）を初期 globals にする。 */
export function globalDefaults(globalTypes: GlobalTypes | undefined): StoryGlobals {
  const out: StoryGlobals = {};
  if (!isPlainObject(globalTypes)) return out;
  for (const [key, value] of Object.entries(globalTypes)) {
    if (isForbiddenKey(key) || !isPlainObject(value)) continue;
    if ('defaultValue' in value && value.defaultValue !== undefined) {
      out[key] = value.defaultValue;
      continue;
    }
    const toolbar = value.toolbar;
    const items = isPlainObject(toolbar) ? toolbar.items : undefined;
    if (Array.isArray(items) && items.length > 0) {
      const first = items[0];
      if (isPlainObject(first) && 'value' in first) out[key] = first.value;
    }
  }
  return out;
}

export function resolveGlobals(
  globalTypes: GlobalTypes | undefined,
  ...sources: readonly (StoryGlobals | undefined | null)[]
): StoryGlobals {
  return mergeRecords<StoryGlobals>(globalDefaults(globalTypes), ...sources);
}
