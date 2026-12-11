/** CSF の生ソース。Docs の Source ブロックで定義を切り出すために使う。 */
const raws = import.meta.glob('../stories/**/*.stories.tsx', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

function normalize(path: string): string {
  // 相対 glob（./・../stories/）と main config 由来の root 相対 glob（/src/stories/）を同じ key に揃える。
  return path.replace(/^\.\//, '').replace(/^\.\.\/stories\//, '').replace(/^\/?(?:.*\/)?src\/stories\//, '');
}

const byPath = new Map<string, string>();
for (const [path, source] of Object.entries(raws)) byPath.set(normalize(path), source);

export function rawStorySource(sourcePath: string | undefined): string | null {
  if (!sourcePath) return null;
  return byPath.get(normalize(sourcePath)) ?? null;
}

export function hasRawStorySource(sourcePath: string | undefined): boolean {
  return rawStorySource(sourcePath) !== null;
}
