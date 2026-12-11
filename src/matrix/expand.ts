import type { ExpandedStory, StoryContext, StoryMeta, Theme, VariantSpec } from '../stories/types';
import { resolveArgs } from '../stories/argTypes.ts';
import { mergeArgTypes, mergeParameters, resolveGlobals } from '../stories/parameters.ts';
import { EMPTY_PREVIEW, type PreviewAnnotations } from '../stories/previewAnnotations.ts';
import { renderStory } from '../stories/renderStory.ts';
import { EMPTY_RUNTIME_SNAPSHOT, storyKeyOf, type RuntimeSnapshot } from '../stories/runtime.ts';
import { wrapActions } from '../stories/actions.ts';
import { indexIdFor } from '../stories/storyIndex.ts';

export const DEFAULT_WIDTHS = [375, 768];
export const DEFAULT_THEMES: Theme[] = ['light', 'dark'];
export const DEFAULT_LOCALES = ['ja'];

export interface ExpandOptions {
  includeAnimated?: boolean;
  preview?: PreviewAnnotations;
  runtime?: RuntimeSnapshot;
}

function annotationOptions(opts: ExpandOptions): {
  preview: PreviewAnnotations;
  runtime: RuntimeSnapshot;
} {
  return { preview: opts.preview ?? EMPTY_PREVIEW, runtime: opts.runtime ?? EMPTY_RUNTIME_SNAPSHOT };
}

/** 1 variant / 1 軸の組み合わせを、preview/meta/story/runtime を合成して展開する。 */
export function expandVariant(
  meta: StoryMeta,
  variant: VariantSpec<unknown>,
  theme: Theme,
  width: number,
  locale: string,
  opts: ExpandOptions = {},
): ExpandedStory {
  const { preview, runtime } = annotationOptions(opts);
  const storyKey = storyKeyOf(meta.id, variant.id);
  const key = `${meta.id}/${variant.id}/${theme}/${width}/${locale}`;
  const argTypes = mergeArgTypes(preview.argTypes, meta.argTypes, variant.argTypes);
  const variantArgs = (variant.args ?? variant.props ?? {}) as Record<string, unknown>;
  const resolvedArgs = resolveArgs(argTypes, preview.args, meta.args, variantArgs, runtime.args[storyKey]);
  const parameters = mergeParameters(preview.parameters, meta.parameters, variant.parameters);
  const args = wrapActions(resolvedArgs, argTypes, parameters, storyKey);
  const globals = {
    ...resolveGlobals(
      preview.globalTypes,
      preview.initialGlobals,
      preview.globals,
      runtime.globals,
      meta.globals,
      variant.globals,
    ),
    theme,
    width,
    locale,
  };
  const decorators = [
    ...(preview.decorators ?? []),
    ...(meta.decorators ?? []),
    ...(variant.decorators ?? []),
  ];
  const loaders = [...(preview.loaders ?? []), ...(meta.loaders ?? []), ...(variant.loaders ?? [])];
  const beforeEach = [...(preview.beforeEach ?? []), ...(meta.beforeEach ?? []), ...(variant.beforeEach ?? [])];
  const afterEach = [...(preview.afterEach ?? []), ...(meta.afterEach ?? []), ...(variant.afterEach ?? [])];
  const play = variant.play ?? meta.play ?? preview.play;
  const baseContext: StoryContext = {
    id: indexIdFor(meta.title, variant.id),
    storyId: meta.id,
    variantId: variant.id,
    name: variant.label,
    kind: meta.title,
    args,
    argTypes,
    globals,
    parameters,
    viewMode: 'story',
    loaded: {},
    theme,
    width,
    locale,
    instanceId: key,
  };

  return {
    key,
    storyKey,
    storyId: meta.id,
    variantId: variant.id,
    theme,
    width,
    locale,
    label: `${meta.title} · ${variant.label} · ${theme} · ${width} · ${locale}`,
    tags: [...meta.tags, ...(variant.tags ?? [])],
    animated: !!variant.animated,
    bodyHeight: variant.height ?? meta.heightAt?.[width] ?? meta.height,
    backdrop: meta.backdrop ?? 'gradient',
    args,
    argTypes,
    globals,
    parameters,
    decorators,
    loaders,
    play,
    beforeEach,
    afterEach,
    context: baseContext,
    render: (provided) => {
      const context: StoryContext = {
        ...baseContext,
        theme: provided.theme,
        width: provided.width,
        locale: provided.locale,
        instanceId: provided.instanceId,
        mutation: provided.mutation,
        loaded: provided.loaded ?? {},
        globals: { ...globals, theme: provided.theme, width: provided.width, locale: provided.locale },
      };
      return renderStory(meta, variant, args, context, decorators);
    },
  };
}

export function expandStories(stories: StoryMeta[], opts: ExpandOptions = {}): ExpandedStory[] {
  const out: ExpandedStory[] = [];
  const { preview, runtime } = annotationOptions(opts);
  for (const meta of stories) {
    const widths = meta.widths ?? DEFAULT_WIDTHS;
    const themes = meta.themes ?? DEFAULT_THEMES;
    const locales = meta.locales ?? DEFAULT_LOCALES;
    for (const variant of meta.variants) {
      if (variant.animated && !opts.includeAnimated) continue;
      for (const locale of locales) {
        for (const theme of themes) {
          for (const width of widths) {
            out.push(expandVariant(meta, variant, theme, width, locale, { preview, runtime }));
          }
        }
      }
    }
  }
  return out;
}
