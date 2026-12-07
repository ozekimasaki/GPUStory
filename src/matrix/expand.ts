import { createElement } from 'react';
import type { ExpandedStory, StoryMeta, Theme } from '../stories/types';

export const DEFAULT_WIDTHS = [375, 768];
export const DEFAULT_THEMES: Theme[] = ['light', 'dark'];
export const DEFAULT_LOCALES = ['ja'];

export interface ExpandOptions {
  includeAnimated?: boolean;
}

export function expandStories(stories: StoryMeta[], opts: ExpandOptions = {}): ExpandedStory[] {
  const out: ExpandedStory[] = [];
  for (const meta of stories) {
    const widths = meta.widths ?? DEFAULT_WIDTHS;
    const themes = meta.themes ?? DEFAULT_THEMES;
    const locales = meta.locales ?? DEFAULT_LOCALES;
    for (const variant of meta.variants) {
      if (variant.animated && !opts.includeAnimated) continue;
      for (const locale of locales) {
        for (const theme of themes) {
          for (const width of widths) {
            out.push({
              key: `${meta.id}/${variant.id}/${theme}/${width}/${locale}`,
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
              render: (ctx) =>
                variant.render
                  ? variant.render(variant.props, ctx)
                  : meta.render
                    ? meta.render(variant.props, ctx)
                    : createElement(meta.component, variant.props),
            });
          }
        }
      }
    }
  }
  return out;
}
