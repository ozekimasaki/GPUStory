import type { StoryMeta } from './types';

export interface StoryRegistry {
  version: number;
  stories: StoryMeta[];
}

let registry: StoryRegistry = { version: 0, stories: [] };
const listeners = new Set<() => void>();

export const storyStore = {
  getSnapshot: (): StoryRegistry => registry,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  set(stories: StoryMeta[]): void {
    registry = { version: registry.version + 1, stories };
    for (const fn of listeners) fn();
  },
};