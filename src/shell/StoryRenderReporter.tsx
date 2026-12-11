import { useEffect } from 'react';
import type { StoryContext } from '../stories/types.ts';
import { notifyStoryRender } from '../stories/previewEvents.ts';

/** 描画セルから onStoryRender / awaitStoryVisible へ通知する。 */
export function StoryRenderReporter({ context }: { context: StoryContext }) {
  useEffect(() => {
    notifyStoryRender(context);
  }, [context.storyId, context.variantId, context.mutation]);
  return null;
}