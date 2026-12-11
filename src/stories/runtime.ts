import type { StoryGlobals } from './types';
import { isForbiddenKey, isPlainObject } from './parameters.ts';

export interface RuntimeSnapshot {
  version: number;
  args: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  globals: Readonly<StoryGlobals>;
}

export const EMPTY_RUNTIME_SNAPSHOT: RuntimeSnapshot = Object.freeze({
  version: 0,
  args: Object.freeze({}),
  globals: Object.freeze({}),
});

let snapshot: RuntimeSnapshot = EMPTY_RUNTIME_SNAPSHOT;
const listeners = new Set<() => void>();

function emit(next: Omit<RuntimeSnapshot, 'version'>): void {
  snapshot = { version: snapshot.version + 1, args: next.args, globals: next.globals };
  for (const listener of [...listeners]) listener();
}

function cleanRecord(source: Record<string, unknown> | undefined | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!isPlainObject(source)) return out;
  for (const [key, value] of Object.entries(source)) {
    if (!isForbiddenKey(key)) out[key] = value;
  }
  return out;
}

export function storyKeyOf(storyId: string, variantId: string): string {
  return `${storyId}/${variantId}`;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): RuntimeSnapshot {
  return snapshot;
}

export function getArgsByKey(storyKey: string): Record<string, unknown> {
  return { ...(snapshot.args[storyKey] ?? {}) };
}

export function setArgsByKey(
  storyKey: string,
  patch: Record<string, unknown>,
  options: { replace?: boolean } = {},
): void {
  if (!storyKey || !isPlainObject(patch)) return;
  const prev = snapshot.args[storyKey] ?? {};
  const nextArgs = options.replace ? cleanRecord(patch) : { ...prev, ...cleanRecord(patch) };
  emit({ args: { ...snapshot.args, [storyKey]: nextArgs }, globals: snapshot.globals });
}

export function resetArgsByKey(storyKey: string, names?: readonly string[]): void {
  if (!storyKey || !(storyKey in snapshot.args)) return;
  if (!names) {
    const nextArgs = { ...snapshot.args };
    delete nextArgs[storyKey];
    emit({ args: nextArgs, globals: snapshot.globals });
    return;
  }
  const prev = { ...(snapshot.args[storyKey] ?? {}) };
  for (const name of names) delete prev[name];
  emit({ args: { ...snapshot.args, [storyKey]: prev }, globals: snapshot.globals });
}

export function setGlobals(patch: StoryGlobals): void {
  if (!isPlainObject(patch)) return;
  emit({
    args: snapshot.args,
    globals: { ...snapshot.globals, ...cleanRecord(patch) },
  });
}

export function resetGlobals(names?: readonly string[]): void {
  if (!names) {
    if (Object.keys(snapshot.globals).length === 0) return;
    emit({ args: snapshot.args, globals: {} });
    return;
  }
  const next = { ...snapshot.globals };
  for (const name of names) delete next[name];
  emit({ args: snapshot.args, globals: next });
}

/** URL の args / globals を 1 回の通知で取り込む。 */
export function hydrate(input: {
  args?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  globals?: StoryGlobals;
}): void {
  let changed = false;
  let args = snapshot.args;
  if (input.args && Object.keys(input.args).length > 0) {
    const next: Record<string, Readonly<Record<string, unknown>>> = { ...args };
    for (const [key, value] of Object.entries(input.args)) {
      if (!key || !isPlainObject(value)) continue;
      next[key] = { ...(next[key] ?? {}), ...cleanRecord(value) };
      changed = true;
    }
    args = next;
  }
  let globals = snapshot.globals;
  if (input.globals && Object.keys(input.globals).length > 0) {
    globals = { ...globals, ...cleanRecord(input.globals) };
    changed = true;
  }
  if (changed) emit({ args, globals });
}

export const runtime = {
  subscribe,
  getSnapshot,
  getArgsByKey,
  setArgsByKey,
  resetArgsByKey,
  setArgs(storyId: string, variantId: string, patch: Record<string, unknown>, options?: { replace?: boolean }): void {
    setArgsByKey(storyKeyOf(storyId, variantId), patch, options);
  },
  resetArgs(storyId: string, variantId: string, names?: readonly string[]): void {
    resetArgsByKey(storyKeyOf(storyId, variantId), names);
  },
  setGlobals,
  resetGlobals,
  hydrate,
};
