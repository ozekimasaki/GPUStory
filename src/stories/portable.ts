import { resolveArgs } from './argTypes.ts';
import { mergeArgTypes, mergeParameters, resolveGlobals } from './parameters.ts';
import { EMPTY_PREVIEW, type PreviewAnnotations } from './previewAnnotations.ts';
import { renderStory } from './renderStory.ts';
import { indexIdFor } from './storyIndex.ts';
import type { StoryContext, StoryMeta, Theme, VariantSpec } from './types.ts';

export interface ComposeOptions {
  /** runtime 相当の上書き。 */
  args?: Record<string, unknown>;
  globals?: Record<string, unknown>;
  theme?: Theme;
  width?: number;
  locale?: string;
  preview?: PreviewAnnotations;
}

export interface PortableStory {
  id: string;
  storyId: string;
  variantId: string;
  name: string;
  kind: string;
  args: Record<string, unknown>;
  argTypes: StoryContext['argTypes'];
  globals: StoryContext['globals'];
  parameters: StoryContext['parameters'];
  context: StoryContext;
  render: (overrides?: { args?: Record<string, unknown>; theme?: Theme; width?: number; locale?: string }) => unknown;
  play?: StoryMeta['play'];
}

/**
 * Storybook の portable stories（composeStory）相当。DOM を要求せず、
 * args / globals / context を合成して描画関数を返す。
 */
export function composeStory<P>(
  meta: StoryMeta<P>,
  variant: VariantSpec<P>,
  options: ComposeOptions = {},
): PortableStory {
  const preview = options.preview ?? EMPTY_PREVIEW;
  const theme: Theme = options.theme ?? 'light';
  const width = options.width ?? meta.widths?.[0] ?? 375;
  const locale = options.locale ?? meta.locales?.[0] ?? 'ja';
  const argTypes = mergeArgTypes(preview.argTypes, meta.argTypes, variant.argTypes);
  const variantArgs = (variant.args ?? variant.props ?? {}) as Record<string, unknown>;
  const args = resolveArgs(argTypes, preview.args, meta.args, variantArgs, options.args);
  const parameters = mergeParameters(preview.parameters, meta.parameters, variant.parameters);
  const globals = {
    ...resolveGlobals(
      preview.globalTypes,
      preview.initialGlobals,
      preview.globals,
      options.globals,
      meta.globals,
      variant.globals,
    ),
    theme,
    width,
    locale,
  };
  const id = indexIdFor(meta.title, variant.id);
  const context: StoryContext = {
    id,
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
    instanceId: `${meta.id}/${variant.id}/${theme}/${width}/${locale}`,
  };
  const decorators = [...(preview.decorators ?? []), ...(meta.decorators ?? []), ...(variant.decorators ?? [])];
  return {
    id,
    storyId: meta.id,
    variantId: variant.id,
    name: variant.label,
    kind: meta.title,
    args,
    argTypes,
    globals,
    parameters,
    context,
    play: variant.play ?? meta.play ?? preview.play,
    render: (overrides = {}) => {
      const renderArgs = { ...args, ...(overrides.args ?? {}) };
      const renderContext: StoryContext = {
        ...context,
        args: renderArgs,
        theme: overrides.theme ?? theme,
        width: overrides.width ?? width,
        locale: overrides.locale ?? locale,
        globals: {
          ...globals,
          theme: overrides.theme ?? theme,
          width: overrides.width ?? width,
          locale: overrides.locale ?? locale,
        },
      };
      return renderStory(meta, variant, renderArgs, renderContext, decorators);
    },
  };
}

/** `composeStories` 相当。story id → variant id → PortableStory。 */
export function composeStories(
  stories: readonly StoryMeta[],
  options: ComposeOptions = {},
): Record<string, Record<string, PortableStory>> {
  const out: Record<string, Record<string, PortableStory>> = {};
  for (const meta of stories) {
    out[meta.id] = {};
    for (const variant of meta.variants) {
      out[meta.id][variant.id] = composeStory(meta, variant, options);
    }
  }
  return out;
}