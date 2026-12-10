import { validateStorySpec } from '../scaffold/spec.ts';
import type { StorySpecInput } from '../scaffold/spec.ts';
import type { StaticStorySource, StoryMeta } from './types';
import { renderMarkup } from './specRender';

const modules = import.meta.glob('./generated/*.story.json', { eager: true }) as Record<string, { default?: unknown }>;

/** dev サーバーが index.html へ注入する、fetch / navigate を許す外部 origin。 */
function fetchOrigins(): string[] {
  if (typeof window === 'undefined') return [];
  const value = (window as unknown as { __STORYCANVAS_FETCH_ORIGINS__?: unknown }).__STORYCANVAS_FETCH_ORIGINS__;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function specToMeta(spec: StorySpecInput, path: string): StoryMeta {
  const base = spec.markup;
  const state = spec.state;
  const staticVariants: Record<string, NonNullable<StaticStorySource['variants']>[string]> = {};
  const variants = spec.variants.map((variant) => {
    const markup = variant.markup ?? base ?? spec.variants[0]?.markup ?? { tag: 'div' };
    staticVariants[variant.id] = markup;
    return {
      id: variant.id,
      label: variant.label ?? variant.id,
      props: variant.props ?? {},
      tags: variant.tags,
      height: variant.height,
      animated: variant.animated === true,
      render: () => renderMarkup(markup, state),
    };
  });
  const rootMarkup = base ?? spec.variants[0]?.markup ?? { tag: 'div' };
  return {
    id: spec.id,
    title: spec.title,
    component: () => renderMarkup(rootMarkup, state),
    tags: ['generated', ...(spec.tags ?? [])],
    variants,
    height: spec.height ?? 180,
    widths: spec.widths,
    themes: spec.themes,
    locales: spec.locales,
    backdrop: spec.backdrop,
    description: spec.description,
    sourcePath: path,
    staticSource: { markup: rootMarkup, state, variants: staticVariants },
  };
}

export const specSource = {
  id: 'spec',
  collect(): StoryMeta[] {
    const out: StoryMeta[] = [];
    const origins = fetchOrigins();
    for (const [path, mod] of Object.entries(modules)) {
      try {
        const raw = (mod?.default ?? mod) as unknown;
        const spec = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
        out.push(specToMeta(validateStorySpec(spec, { fetchOrigins: origins }), path));
      } catch (e) {
        console.warn(`[storycanvas] skip invalid story spec ${path}: ${String(e instanceof Error ? e.message : e)}`);
      }
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  },
};
