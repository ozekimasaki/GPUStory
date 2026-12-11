import type { ArgTypes, StoryParameters } from './types';
import { isPlainObject } from './parameters.ts';
import { channel } from './channel.ts';

export interface ActionLogEntry {
  id: number;
  name: string;
  storyKey: string;
  args: readonly unknown[];
  at: number;
}

export interface SpyCall {
  args: readonly unknown[];
  at: number;
}

export interface SpyFn {
  (...args: unknown[]): unknown;
  readonly _isMockFunction: true;
  readonly mock: { calls: SpyCall[] };
  mockClear(): SpyFn;
  mockReset(): SpyFn;
  mockImplementation(next: (...args: unknown[]) => unknown): SpyFn;
  getCallCount(): number;
}

const MAX_LOG = 200;
let log: readonly ActionLogEntry[] = Object.freeze([]);
let nextId = 1;
const logListeners = new Set<() => void>();

function emitLog(next: readonly ActionLogEntry[]): void {
  log = next;
  for (const listener of [...logListeners]) listener();
}

export function subscribeActions(listener: () => void): () => void {
  logListeners.add(listener);
  return () => logListeners.delete(listener);
}

export function getActionLog(): readonly ActionLogEntry[] {
  return log;
}

export function clearActionLog(): void {
  if (log.length === 0) return;
  emitLog(Object.freeze([]));
}

export function recordAction(name: string, storyKey: string, args: readonly unknown[]): ActionLogEntry {
  const entry: ActionLogEntry = { id: nextId++, name, storyKey, args, at: Date.now() };
  emitLog(Object.freeze([entry, ...log].slice(0, MAX_LOG)));
  channel.emit('storyAction', entry);
  return entry;
}

/** `storybook/test` の `fn()`。呼び出しを記録し、実装があればその戻り値を返す。 */
export function createSpy(impl?: (...args: unknown[]) => unknown): SpyFn {
  let implementation = impl;
  const calls: SpyCall[] = [];
  const spy = function spyFn(this: unknown, ...args: unknown[]): unknown {
    calls.push({ args, at: Date.now() });
    if (implementation) return implementation.apply(this, args);
    return undefined;
  } as SpyFn;
  Object.defineProperties(spy, {
    _isMockFunction: { value: true },
    mock: { configurable: true, get: () => ({ calls }) },
    mockClear: {
      configurable: true,
      value: () => {
        calls.length = 0;
        return spy;
      },
    },
    mockReset: {
      configurable: true,
      value: () => {
        calls.length = 0;
        implementation = undefined;
        return spy;
      },
    },
    mockImplementation: {
      configurable: true,
      value: (next: (...args: unknown[]) => unknown) => {
        implementation = next;
        return spy;
      },
    },
    getCallCount: { configurable: true, value: () => calls.length },
  });
  return spy;
}

const actionSpies = new Map<string, SpyFn>();

export function actionSpy(name: string, storyKey: string): SpyFn {
  const key = `${storyKey}\u0000${name}`;
  let spy = actionSpies.get(key);
  if (!spy) {
    spy = createSpy((...args: unknown[]) => {
      recordAction(name, storyKey, args);
    });
    // 記録済みの spy を wrapActions の最終段で二重に instrument しないための印。
    Object.defineProperty(spy, '__scActionName', { value: name, configurable: true });
    actionSpies.set(key, spy);
  }
  return spy;
}

export interface ActionOptions {
  disable?: boolean;
  argTypesRegex?: string | RegExp;
}

interface InstrumentedFn {
  (...args: unknown[]): unknown;
  readonly _isMockFunction: true;
  readonly mock: { calls: SpyCall[] };
  mockClear(): unknown;
  mockReset(): unknown;
  mockImplementation(next: (...args: unknown[]) => unknown): unknown;
  readonly __scActionName: string;
}

function isInstrumented(value: unknown): value is InstrumentedFn {
  return typeof value === 'function' && (value as { __scActionName?: unknown }).__scActionName !== undefined;
}

/** 既存の関数（fn() spy を含む）を、呼び出しを Actions に記録する関数で包む。 */
export function instrumentAction(name: string, storyKey: string, target: (...args: unknown[]) => unknown): InstrumentedFn {
  const spy = createSpy((...args: unknown[]) => {
    recordAction(name, storyKey, args);
    return target.apply(undefined, args);
  }) as unknown as InstrumentedFn;
  const source = target as unknown as Partial<SpyFn>;
  const delegate = (method: 'mockClear' | 'mockReset' | 'mockImplementation') =>
    typeof source[method] === 'function'
      ? (...args: unknown[]) => {
          (source[method] as (...inner: unknown[]) => unknown).apply(source, args);
          return spy;
        }
      : () => spy;
  Object.defineProperties(spy, {
    mockClear: { value: delegate('mockClear') },
    mockReset: { value: delegate('mockReset') },
    mockImplementation: { value: delegate('mockImplementation') },
    mock: { get: () => (source.mock ? (source.mock as unknown) : { calls: [] }) },
    __scActionName: { value: name },
  });
  return spy;
}

function readActionOptions(parameters: StoryParameters | undefined): ActionOptions {
  const raw = parameters?.actions;
  if (!isPlainObject(raw)) return {};
  const options = raw as Record<string, unknown>;
  return {
    disable: options.disable === true,
    argTypesRegex:
      typeof options.argTypesRegex === 'string' || options.argTypesRegex instanceof RegExp
        ? options.argTypesRegex
        : undefined,
  };
}

function matcher(regex: string | RegExp | undefined): ((name: string) => boolean) | null {
  if (!regex) return null;
  if (regex instanceof RegExp) return (name) => regex.test(name);
  try {
    const compiled = new RegExp(regex);
    return (name) => compiled.test(name);
  } catch {
    console.warn(`[storycanvas] invalid parameters.actions.argTypesRegex: ${regex}`);
    return null;
  }
}

/**
 * argTypes の `action` と parameters.actions.argTypesRegex に従って、
 * args の関数を action spy に置き換える。ユーザーが明示した関数は残す。
 */
export function wrapActions(
  args: Record<string, unknown>,
  argTypes: ArgTypes | undefined,
  parameters: StoryParameters | undefined,
  storyKey: string,
): Record<string, unknown> {
  const options = readActionOptions(parameters);
  if (options.disable) return args;
  const regex = matcher(options.argTypesRegex);
  const named = new Map<string, string>();
  for (const [key, argType] of Object.entries(argTypes ?? {})) {
    if (!isPlainObject(argType)) continue;
    const action = argType.action;
    if (action && typeof action === 'object') {
      const explicit = (action as { name?: unknown }).name;
      named.set(key, typeof explicit === 'string' && explicit ? explicit : key);
    } else if (action) {
      named.set(key, typeof action === 'string' ? action : key);
    }
  }
  const next = { ...args };
  for (const [key, name] of named) {
    const value = next[key];
    if (typeof value === 'function') {
      if (!isInstrumented(value)) next[key] = instrumentAction(name, storyKey, value as (...a: unknown[]) => unknown);
    } else {
      next[key] = actionSpy(name, storyKey);
    }
  }
  if (regex) {
    for (const key of Object.keys(next)) {
      if (named.has(key)) continue;
      const value = next[key];
      if (typeof value === 'function') {
        if (!isInstrumented(value)) next[key] = instrumentAction(key, storyKey, value as (...a: unknown[]) => unknown);
      } else if (regex(key)) {
        next[key] = actionSpy(key, storyKey);
      }
    }
  }
  for (const key of Object.keys(next)) {
    if (named.has(key)) continue;
    const value = next[key];
    if (
      typeof value === 'function' &&
      (value as { _isMockFunction?: unknown })._isMockFunction === true &&
      !isInstrumented(value)
    ) {
      next[key] = instrumentAction(key, storyKey, value as (...a: unknown[]) => unknown);
    }
  }
  return next;
}

