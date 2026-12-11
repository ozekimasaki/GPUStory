import { storyStore } from './store.ts';
import type { StoryMeta } from './types.ts';
import { csfSource } from './csf.ts';
import { specSource } from './specSource.ts';
import { nativeStoryFiles } from 'virtual:sc-story-files';

export interface StorySource {
  id: string;
  collect(): StoryMeta[] | Promise<StoryMeta[]>;
}

// `.storybook/main.ts` の stories glob から Vite の virtual module が作る。
const modules = nativeStoryFiles as Record<string, { meta?: unknown }>;

function isStoryMeta(v: unknown): v is StoryMeta {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  const componentOk = typeof m.component === 'function' || (typeof m.component === 'object' && m.component !== null);
  return (
    typeof m.id === 'string' &&
    typeof m.title === 'string' &&
    componentOk &&
    Array.isArray(m.variants) &&
    typeof m.height === 'number'
  );
}

export const globSource = {
  id: 'glob',
  collect(): StoryMeta[] {
    const out: StoryMeta[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      const meta = mod?.meta;
      if (isStoryMeta(meta)) out.push({ ...meta, sourcePath: meta.sourcePath ?? path });
      else console.warn(`[storycanvas] skip invalid story module: ${path}`);
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  },
} satisfies StorySource;

function collectSync(source: StorySource): StoryMeta[] {
  const out = source.collect();
  if (Array.isArray(out)) return out;
  console.warn(`[storycanvas] source "${source.id}" returned a Promise; the sync loader cannot await it`);
  return [];
}

export function loadStories(): void {
  const seen = new Set<string>();
  const stories: StoryMeta[] = [];
  for (const story of [...collectSync(globSource), ...collectSync(specSource), ...collectSync(csfSource)]) {
    if (seen.has(story.id)) {
      console.warn(`[storycanvas] duplicate story id skipped: ${story.id}`);
      continue;
    }
    seen.add(story.id);
    stories.push(story);
  }
  storyStore.set(stories.sort((a, b) => a.id.localeCompare(b.id)));
}

loadStories();

if (import.meta.hot) {
  import.meta.hot.accept();
}