// SSR（Vite dev と CLI build）から story index を作る。ブラウザ専用 API を使わない。
import './loader.ts';
import { storyStore } from './store.ts';
import { buildStoryIndex, type StoryIndexEntry } from './storyIndex.ts';
import { autodocsEntries, mergeDocsEntries, mdxDocsEntries, type DocsEntry } from '../docs/registry.ts';
import { mdxDocFiles } from '../docs/mdx.ts';

export interface StaticIndex {
  v: 5;
  entries: Record<string, StoryIndexEntry | DocsEntry>;
}

export function staticIndex(): StaticIndex {
  const stories = storyStore.getSnapshot().stories;
  const entries = [
    ...buildStoryIndex(stories),
    ...mergeDocsEntries(autodocsEntries(stories), mdxDocsEntries(mdxDocFiles)),
  ].sort((a, b) => a.id.localeCompare(b.id));
  return {
    v: 5,
    entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])),
  };
}