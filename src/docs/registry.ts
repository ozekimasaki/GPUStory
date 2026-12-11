import type { StoryIndexEntry } from '../stories/storyIndex.ts';
import { indexIdFor, slugify } from '../stories/storyIndex.ts';
import type { StoryMeta } from '../stories/types.ts';
import type { MdxFrontmatter } from './source.ts';

export interface DocsEntry extends Omit<StoryIndexEntry, 'type'> {
  type: 'docs';
  docsKind: 'autodocs' | 'mdx';
  /** MDX エントリのみ。raw ソースのキー。 */
  mdxPath?: string;
  /** MDX frontmatter の of。story の title / index id / story key を解決する。 */
  of?: string;
}

export interface MdxDocFile {
  path: string;
  source: string;
  frontmatter: MdxFrontmatter;
  body: string;
}

/** Storybook v8 と同じく、meta の `tags: ['autodocs']` か `parameters.docs.autodocs` で有効化する。 */
export function autodocsEnabled(meta: StoryMeta): boolean {
  if (meta.autodocs === true) return true;
  const docs = (meta.parameters as { docs?: { autodocs?: unknown } } | undefined)?.docs;
  return docs?.autodocs === true;
}

export function autodocsEntries(stories: readonly StoryMeta[]): DocsEntry[] {
  const out: DocsEntry[] = [];
  const used = new Map<string, number>();
  for (const meta of stories) {
    if (!autodocsEnabled(meta)) continue;
    const base = `${slugify(meta.title)}--docs`;
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    out.push({
      id: seen === 0 ? base : `${base}-${seen + 1}`,
      title: meta.title,
      name: 'Docs',
      storyId: meta.id,
      variantId: 'docs',
      tags: [...new Set([...meta.tags, 'docs'])],
      importPath: meta.sourcePath ?? '',
      type: 'docs',
      docsKind: 'autodocs',
    });
  }
  return out;
}

export function mdxDocsEntries(files: readonly MdxDocFile[]): DocsEntry[] {
  const out: DocsEntry[] = [];
  const used = new Map<string, number>();
  for (const file of files) {
    const fallback = file.path
      .replace(/^.*\//, '')
      .replace(/\.docs\.mdx$/, '')
      .replace(/[-_]+/g, ' ');
    const title = file.frontmatter.title?.trim() || fallback;
    const base = `${slugify(title)}--docs`;
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    out.push({
      id: seen === 0 ? base : `${base}-${seen + 1}`,
      title,
      name: 'Docs',
      storyId: `docs/${slugify(title)}`,
      variantId: 'docs',
      tags: ['docs', 'mdx'],
      importPath: file.path,
      type: 'docs',
      docsKind: 'mdx',
      mdxPath: file.path,
      of: file.frontmatter.of,
    });
  }
  return out;
}

/** 同じ id の MDX が autodocs を置き換える（Storybook の `docs` 上書きと同じ扱い）。 */
export function mergeDocsEntries(autodocs: readonly DocsEntry[], mdx: readonly DocsEntry[]): DocsEntry[] {
  const byId = new Map<string, DocsEntry>();
  for (const entry of autodocs) byId.set(entry.id, entry);
  for (const entry of mdx) byId.set(entry.id, entry);
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function docsPath(entry: Pick<DocsEntry, 'id'>): string {
  return `/docs/${entry.id}`;
}

/** Storybook index の entry が docs かを型安全に判定する。 */
export function isDocsEntry(entry: StoryIndexEntry): entry is DocsEntry {
  return entry.type === 'docs' && 'docsKind' in entry;
}

/** docs の `of` を index の story entry に解決する。 */
export function resolveDocsOf(
  of: string | undefined,
  index: readonly StoryIndexEntry[],
): StoryIndexEntry | null {
  if (!of) return null;
  const raw = of.trim();
  if (!raw) return null;
  return (
    index.find((entry) => entry.id === raw) ??
    index.find((entry) => entry.title === raw) ??
    index.find((entry) => `${entry.storyId}/${entry.variantId}` === raw) ??
    index.find((entry) => entry.storyId === raw) ??
    index.find((entry) => entry.title.toLowerCase() === raw.toLowerCase()) ??
    index.find((entry) => entry.id === indexIdFor(raw, 'default')) ??
    null
  );
}
