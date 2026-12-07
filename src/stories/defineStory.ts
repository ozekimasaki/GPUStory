import type { StoryMeta } from './types';

export function defineStory<P>(meta: StoryMeta<P>): StoryMeta<P> {
  return meta;
}