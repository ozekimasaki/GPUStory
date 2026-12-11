import { storyStore } from './store.ts';
import { expandVariant } from '../matrix/expand.ts';
import type { StoryContext, StoryMeta } from './types.ts';
import { runStoryContextHooks } from './previewEvents.ts';
import { getProjectAnnotations } from './previewApi.ts';

/** `setStories` 相当。登録済み story を差し替える（manager 連携・テスト用）。 */
export function setStories(stories: StoryMeta[]): void {
  storyStore.set(stories);
}

/** 登録済み story の代表 context（先頭 variant / 既定の軸）。 */
export function getStoryContext(storyId: string): StoryContext | null {
  const meta = storyStore.getSnapshot().stories.find((story) => story.id === storyId);
  if (!meta || meta.variants.length === 0) return null;
  const variant = meta.variants[0];
  const instance = expandVariant(meta, variant, 'light', meta.widths?.[0] ?? 375, meta.locales?.[0] ?? 'ja', {
    preview: getProjectAnnotations(),
  });
  runStoryContextHooks(storyId, instance.context);
  return instance.context;
}