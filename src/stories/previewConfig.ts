import { mergePreviewAnnotations, normalizePreview, type PreviewAnnotations } from './previewAnnotations.ts';

const modules = import.meta.glob('../../.storybook/preview.{ts,tsx,js,jsx,mjs}', { eager: true }) as Record<
  string,
  { default?: unknown }
>;

function collect(): PreviewAnnotations {
  let out: PreviewAnnotations = {};
  for (const path of Object.keys(modules).sort()) {
    const mod = modules[path];
    out = mergePreviewAnnotations(out, normalizePreview(mod?.default ?? mod));
  }
  return out;
}

/** `.storybook/preview.*` が無ければ空。ビルド時に静的に解決される。 */
export const previewAnnotations: PreviewAnnotations = collect();
