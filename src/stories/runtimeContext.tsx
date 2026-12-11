import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { runtime } from './runtime';
import type { StoryContext, StoryGlobals, StoryParameters } from './types';

export interface StoryRuntimeValue {
  storyKey: string;
  args: Record<string, unknown>;
  globals: StoryGlobals;
  parameters: StoryParameters;
  context: StoryContext;
}

const RuntimeContext = createContext<StoryRuntimeValue | null>(null);

export function StoryRuntimeProvider({ value, children }: { value: StoryRuntimeValue; children: ReactNode }) {
  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}

export function useStoryRuntime(): StoryRuntimeValue | null {
  return useContext(RuntimeContext);
}

export function useStoryContext(): StoryContext | null {
  return useContext(RuntimeContext)?.context ?? null;
}

export function useArgs(): [
  Record<string, unknown>,
  (patch: Record<string, unknown>) => void,
  (names?: readonly string[]) => void,
] {
  const runtimeValue = useContext(RuntimeContext);
  const key = runtimeValue?.storyKey ?? '';
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const args = useMemo(
    () => ({ ...(runtimeValue?.args ?? {}), ...(key ? (snapshot.args[key] ?? {}) : {}) }),
    [runtimeValue?.args, key, snapshot],
  );
  const updateArgs = useCallback(
    (patch: Record<string, unknown>) => {
      if (key) runtime.setArgsByKey(key, patch);
    },
    [key],
  );
  const resetArgs = useCallback(
    (names?: readonly string[]) => {
      if (key) runtime.resetArgsByKey(key, names);
    },
    [key],
  );
  return [args, updateArgs, resetArgs];
}

export function useGlobals(): [
  StoryGlobals,
  (patch: StoryGlobals) => void,
  (names?: readonly string[]) => void,
] {
  const runtimeValue = useContext(RuntimeContext);
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const globals = useMemo(
    () => ({ ...(runtimeValue?.globals ?? {}), ...snapshot.globals }),
    [runtimeValue?.globals, snapshot],
  );
  return [globals, runtime.setGlobals, runtime.resetGlobals];
}

function readPath(source: Record<string, unknown>, key: string): unknown {
  let node: unknown = source;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

export function useLoaderData<T = Record<string, unknown>>(): T {
  const runtimeValue = useContext(RuntimeContext);
  return (runtimeValue?.context.loaded ?? {}) as T;
}

export function useParameter<T>(key: string, defaultValue?: T): T {
  const runtimeValue = useContext(RuntimeContext);
  const value = readPath(runtimeValue?.parameters ?? {}, key);
  return (value === undefined ? defaultValue : value) as T;
}
