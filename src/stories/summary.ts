import type { StoryMeta, StorySummary } from './types';

export function summarizeStory(meta: StoryMeta): StorySummary {
  return {
    id: meta.id,
    title: meta.title,
    tags: [...meta.tags],
    height: meta.height,
    variants: meta.variants.map((v) => ({
      id: v.id,
      label: v.label,
      ...(v.height !== undefined ? { height: v.height } : {}),
      ...(v.animated ? { animated: true } : {}),
      ...(v.tags?.length ? { tags: [...v.tags] } : {}),
    })),
    ...(meta.widths ? { widths: [...meta.widths] } : {}),
    ...(meta.themes ? { themes: [...meta.themes] } : {}),
    ...(meta.locales ? { locales: [...meta.locales] } : {}),
    ...(meta.backdrop ? { backdrop: meta.backdrop } : {}),
    ...(meta.description ? { description: meta.description } : {}),
    ...(meta.sourcePath ? { sourcePath: meta.sourcePath } : {}),
  };
}
