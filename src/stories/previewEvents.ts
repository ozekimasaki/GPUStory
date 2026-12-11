import type { StoryContext } from './types.ts';

export type StoryRenderHook = (context: StoryContext) => void;
export type StoryContextHook = (storyId: string, context: StoryContext) => void;

const renderHooks = new Set<StoryRenderHook>();
const contextHooks = new Set<StoryContextHook>();
const visible = new Set<string>();
const waiters = new Map<string, Set<(value: boolean) => void>>();

export function onStoryRender(hook: StoryRenderHook): () => void {
  renderHooks.add(hook);
  return () => {
    renderHooks.delete(hook);
  };
}

/** getStoryContext が返す直前に context を観測・変更できるフック。 */
export function onGetStoryContext(hook: StoryContextHook): () => void {
  contextHooks.add(hook);
  return () => {
    contextHooks.delete(hook);
  };
}

export function notifyStoryRender(context: StoryContext): void {
  for (const hook of [...renderHooks]) {
    try {
      hook(context);
    } catch (error) {
      console.warn('[storycanvas] onStoryRender hook failed', error);
    }
  }
  if (context.storyId) markStoryVisible(context.storyId);
}

export function runStoryContextHooks(storyId: string, context: StoryContext): void {
  for (const hook of [...contextHooks]) {
    try {
      hook(storyId, context);
    } catch (error) {
      console.warn('[storycanvas] onGetStoryContext hook failed', error);
    }
  }
}

function markStoryVisible(storyId: string): void {
  if (visible.has(storyId)) return;
  visible.add(storyId);
  const pending = waiters.get(storyId);
  if (!pending) return;
  waiters.delete(storyId);
  for (const resolve of pending) resolve(true);
}

export function isStoryVisible(storyId: string): boolean {
  return visible.has(storyId);
}

/** story が描画されたら resolve する。既に描画済みなら即時。タイムアウトで false。 */
export function awaitStoryVisible(
  storyId: string,
  options: { timeoutMs?: number } = {},
): Promise<boolean> {
  if (visible.has(storyId)) return Promise.resolve(true);
  const timeoutMs = options.timeoutMs ?? 5000;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      const pending = waiters.get(storyId);
      pending?.delete(finish);
      if (pending && pending.size === 0) waiters.delete(storyId);
      resolve(value);
    };
    const pending = waiters.get(storyId) ?? new Set<(value: boolean) => void>();
    pending.add(finish);
    waiters.set(storyId, pending);
    if (timeoutMs > 0) setTimeout(() => finish(false), timeoutMs);
  });
}

/** テスト用のリセット。 */
export function resetStoryVisibility(): void {
  visible.clear();
}