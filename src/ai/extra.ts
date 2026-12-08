import { createElement } from 'react';
import type { ExpandedStory, StoryMeta, Theme } from '../stories/types';

export interface ExtraInstanceSpec {
  id: string;
  storyId: string;
  variantId: string;
  theme: Theme;
  width: number;
  locale: string;
  count: number;
  createdAt: string;
}

export const EXTRA_STORAGE_KEY = 'storycanvas.ai.instances.v1';
const MAX_COUNT = 50;

function isSpec(value: unknown): value is ExtraInstanceSpec {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<ExtraInstanceSpec>;
  return (
    typeof s.id === 'string' &&
    typeof s.storyId === 'string' &&
    typeof s.variantId === 'string' &&
    (s.theme === 'light' || s.theme === 'dark') &&
    typeof s.width === 'number' &&
    Number.isFinite(s.width) &&
    typeof s.locale === 'string' &&
    typeof s.count === 'number' &&
    Number.isInteger(s.count) &&
    s.count >= 1 &&
    s.count <= MAX_COUNT &&
    typeof s.createdAt === 'string'
  );
}

export function loadExtraSpecs(): ExtraInstanceSpec[] {
  try {
    const raw = localStorage.getItem(EXTRA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSpec);
  } catch {
    return [];
  }
}

export function saveExtraSpecs(specs: readonly ExtraInstanceSpec[]): void {
  try {
    if (specs.length === 0) localStorage.removeItem(EXTRA_STORAGE_KEY);
    else localStorage.setItem(EXTRA_STORAGE_KEY, JSON.stringify(specs));
  } catch {
    // storage 不可でもセッション内では効く
  }
}

/** 追加インスタンスは固有の variantId を持つ。同一 variantId だと layout が1セルに畳むため。 */
export function expandExtra(
  specs: readonly ExtraInstanceSpec[],
  stories: readonly StoryMeta[],
  opts: { includeAnimated?: boolean } = {},
): ExpandedStory[] {
  const out: ExpandedStory[] = [];
  for (const spec of specs) {
    const meta = stories.find((s) => s.id === spec.storyId);
    const variant = meta?.variants.find((v) => v.id === spec.variantId);
    if (!meta || !variant) continue;
    if (variant.animated && !opts.includeAnimated) continue;
    for (let i = 1; i <= spec.count; i += 1) {
      const variantId = `${variant.id}#${spec.id}-${i}`;
      out.push({
        key: `${meta.id}/${variantId}/${spec.theme}/${spec.width}/${spec.locale}`,
        storyId: meta.id,
        variantId,
        theme: spec.theme,
        width: spec.width,
        locale: spec.locale,
        label: `${meta.title} · ${variant.label} · ${spec.theme} · ${spec.width} · ${spec.locale} · AI#${i}`,
        tags: [...meta.tags, ...(variant.tags ?? []), 'ai'],
        animated: !!variant.animated,
        bodyHeight: variant.height ?? meta.heightAt?.[spec.width] ?? meta.height,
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
  return out;
}

export function newSpecId(): string {
  return `ai${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
}
