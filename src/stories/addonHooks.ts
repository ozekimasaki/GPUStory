import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { addons } from './addonStore.ts';

type ChannelHandler = (...args: unknown[]) => void;

/** Storybook manager-api の useChannel。イベント購読と emit を返す。 */
export function useChannel(
  eventMap: Record<string, ChannelHandler>,
  deps: readonly unknown[] = [],
): (event: string, ...args: unknown[]) => void {
  const mapRef = useRef(eventMap);
  mapRef.current = eventMap;
  useEffect(() => {
    const channel = addons.getChannel();
    const subscriptions = Object.keys(mapRef.current).map((event) =>
      channel.on(event, (...args) => mapRef.current[event]?.(...args)),
    );
    return () => {
      for (const off of subscriptions) off();
    };
    // Storybook と同じく、呼び出し側が deps で再購読を制御する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return useCallback((event: string, ...args: unknown[]) => {
    addons.getChannel().emit(event, ...args);
  }, []);
}

const addonStates = new Map<string, unknown>();
const addonStateListeners = new Set<() => void>();

function notifyAddonState(): void {
  for (const listener of [...addonStateListeners]) listener();
}

/** Storybook manager-api の useAddonState。addon ごとの状態を manager セッション内で保持する。 */
export function useAddonState<S>(addonId: string, initial: S): [S, (value: S | ((prev: S) => S)) => void] {
  const state = useSyncExternalStore(
    (listener) => {
      addonStateListeners.add(listener);
      return () => addonStateListeners.delete(listener);
    },
    () => (addonStates.has(addonId) ? (addonStates.get(addonId) as S) : initial),
    () => (addonStates.has(addonId) ? (addonStates.get(addonId) as S) : initial),
  );
  const setState = useCallback(
    (value: S | ((prev: S) => S)) => {
      const current = addonStates.has(addonId) ? (addonStates.get(addonId) as S) : initial;
      addonStates.set(addonId, typeof value === 'function' ? (value as (prev: S) => S)(current) : value);
      notifyAddonState();
    },
    [addonId, initial],
  );
  return [state, setState];
}

export interface ManagerState {
  storyId: string | null;
  viewMode: 'story' | 'docs';
  path: string | null;
  panel: string;
  panelOpen: boolean;
}

let managerState: ManagerState = {
  storyId: null,
  viewMode: 'story',
  path: null,
  panel: 'controls',
  panelOpen: false,
};
const managerListeners = new Set<() => void>();
const managerActions: { selectStory: ((storyId: string) => boolean) | null } = { selectStory: null };

export function setManagerState(patch: Partial<ManagerState>): void {
  const next = { ...managerState, ...patch };
  if (
    next.storyId === managerState.storyId &&
    next.viewMode === managerState.viewMode &&
    next.path === managerState.path &&
    next.panel === managerState.panel &&
    next.panelOpen === managerState.panelOpen
  ) {
    return;
  }
  managerState = next;
  for (const listener of [...managerListeners]) listener();
}

export function getManagerState(): ManagerState {
  return managerState;
}

export function subscribeManagerState(listener: () => void): () => void {
  managerListeners.add(listener);
  return () => managerListeners.delete(listener);
}

/** App が manager 遷移を差し込む。addon から story を選ぶために使う。 */
export function setManagerActions(actions: { selectStory: (storyId: string) => boolean }): () => void {
  managerActions.selectStory = actions.selectStory;
  return () => {
    if (managerActions.selectStory === actions.selectStory) managerActions.selectStory = null;
  };
}

export function useStorybookState(): ManagerState {
  return useSyncExternalStore(subscribeManagerState, getManagerState, getManagerState);
}

/** Storybook manager-api の最小互換。全 API ではなく、addon が使う読み取りと遷移だけ。 */
export function useStorybookApi(): {
  getCurrentStoryData: () => { id: string | null; viewMode: 'story' | 'docs' } | null;
  selectStory: (storyId: string) => boolean;
  getPath: () => string | null;
} {
  const state = useStorybookState();
  return {
    getCurrentStoryData: () => (state.storyId ? { id: state.storyId, viewMode: state.viewMode } : null),
    selectStory: (storyId: string) => managerActions.selectStory?.(storyId) ?? false,
    getPath: () => state.path,
  };
}
