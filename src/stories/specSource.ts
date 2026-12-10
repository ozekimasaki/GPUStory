import { validateStorySpec } from '../scaffold/spec.ts';
import type { StorySpecInput } from '../scaffold/spec.ts';
import type { StoryMeta } from './types';
import { renderMarkup } from './specRender';

const modules = import.meta.glob('./generated/*.story.json', { eager: true }) as Record<string, { default?: unknown }>;

function specToMeta(spec: StorySpecInput, path: string): StoryMeta {
  const base = spec.markup;
  const variants = spec.variants.map((variant) => {
    const markup = variant.markup ?? base;
    return {
      id: variant.id,
      label: variant.label ?? variant.id,
      props: variant.props ?? {},
      tags: variant.tags,
      height: variant.height,
      animated: variant.animated === true,
      render: () => renderMarkup(markup ?? { tag: 'div' }),
    };
  });
  return {
    id: spec.id,
    title: spec.title,
    component: () => renderMarkup(base ?? spec.variants[0]?.markup ?? { tag: 'div' }),
    tags: ['generated', ...(spec.tags ?? [])],
    variants,
    height: spec.height ?? 180,
    widths: spec.widths,
    themes: spec.themes,
    locales: spec.locales,
    backdrop: spec.backdrop,
    description: spec.description,
    sourcePath: path,
  };
}

export const specSource = {
  id: 'spec',
  collect(): StoryMeta[] {
    const out: StoryMeta[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      try {
        const raw = (mod?.default ?? mod) as unknown;
        const spec = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
        out.push(specToMeta(validateStorySpec(spec), path));
      } catch (e) {
        console.warn(`[storycanvas] skip invalid story spec ${path}: ${String(e instanceof Error ? e.message : e)}`);
      }
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  },
};
