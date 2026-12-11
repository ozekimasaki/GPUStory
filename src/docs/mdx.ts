import type { ComponentType } from 'react';
import type { MdxDocFile } from './registry';
import { splitFrontmatter } from './source';

const rawDocs = import.meta.glob('../**/*.docs.mdx', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

export const mdxDocFiles: MdxDocFile[] = Object.entries(rawDocs)
  .map(([path, source]) => {
    const { frontmatter, body } = splitFrontmatter(source);
    return { path, source, frontmatter, body };
  })
  .sort((a, b) => a.path.localeCompare(b.path));

export function findMdxDoc(path: string): MdxDocFile | null {
  return mdxDocFiles.find((file) => file.path === path) ?? null;
}

/**
 * 実行時 MDX は import を解決できないため、blocks / 相対 import 行だけを取り除く。
 * ブロックは DocsView が components として渡す。
 */
export function stripUnsupportedImports(source: string): string {
  return source
    .replace(/^\s*import\s+[^;]*?from\s+['"](?:@storybook\/(?:addon-docs|blocks)[^'"]*)['"]\s*;?\s*$/gm, '')
    .replace(/^\s*import\s+[^;]*?from\s+['"]\.\.?\/[^'"]*['"]\s*;?\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n');
}

const cache = new Map<string, Promise<ComponentType<{ components?: Record<string, unknown> }>>>();

export function compileMdxDoc(path: string): Promise<ComponentType<{ components?: Record<string, unknown> }>> {
  const cached = cache.get(path);
  if (cached) return cached;
  const promise = (async () => {
    const file = findMdxDoc(path);
    if (!file) throw new Error(`MDX doc not found: ${path}`);
    const [{ evaluate }, runtime] = await Promise.all([
      import('@mdx-js/mdx'),
      import('react/jsx-runtime'),
    ]);
    const module = await evaluate(stripUnsupportedImports(file.body), {
      ...runtime,
      baseUrl: import.meta.url,
    });
    return module.default as ComponentType<{ components?: Record<string, unknown> }>;
  })();
  cache.set(path, promise);
  promise.catch(() => cache.delete(path));
  return promise;
}
