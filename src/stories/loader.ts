import { storyStore } from './store';
import type { StoryMeta } from './types';

export interface StorySource {
  id: string;
  collect(): StoryMeta[] | Promise<StoryMeta[]>;
}

const modules = import.meta.glob('./**/*.story.tsx', { eager: true }) as Record<string, { meta?: unknown }>;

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
      if (isStoryMeta(mod?.meta)) out.push(mod.meta);
      else console.warn(`[storycanvas] skip invalid story module: ${path}`);
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  },
} satisfies StorySource;

export function loadStories(): void {
  storyStore.set(globSource.collect());
}

loadStories();

if (import.meta.hot) {
  import.meta.hot.accept();
}