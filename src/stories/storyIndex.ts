import type { StoryMeta } from './types';

export interface StoryIndexEntry {
  id: string;
  title: string;
  name: string;
  storyId: string;
  variantId: string;
  tags: string[];
  importPath: string;
  type: 'story';
}

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\uffff]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'story';
}

export function indexIdFor(title: string, variantId: string): string {
  return `${slugify(title)}--${slugify(variantId)}`;
}

/** variant ごとに 1 entry。id 衝突は生成順に `-2` を足して index 内で一意にする。 */
export function buildStoryIndex(stories: readonly StoryMeta[]): StoryIndexEntry[] {
  const used = new Map<string, number>();
  const out: StoryIndexEntry[] = [];
  for (const meta of stories) {
    for (const variant of meta.variants) {
      const base = indexIdFor(meta.title, variant.id);
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      const id = seen === 0 ? base : `${base}-${seen + 1}`;
      const tags = [...new Set([...meta.tags, ...(variant.tags ?? [])])];
      out.push({
        id,
        title: meta.title,
        name: variant.label,
        storyId: meta.id,
        variantId: variant.id,
        tags,
        importPath: meta.sourcePath ?? '',
        type: 'story',
      });
    }
  }
  return out;
}

export function findIndexEntry(
  index: readonly StoryIndexEntry[],
  storyId: string,
  variantId: string,
): StoryIndexEntry | null {
  return index.find((entry) => entry.storyId === storyId && entry.variantId === variantId) ?? null;
}
