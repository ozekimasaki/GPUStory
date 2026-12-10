import { createElement, type ComponentType, type ReactNode } from 'react';
import type { Backdrop, StoryContext, StoryMeta, Theme, VariantSpec } from './types';
import type { StorySource } from './loader';

type AnyFn = (...args: any[]) => any;

const DEFAULT_HEIGHT = 180;

export interface CsfStoryParameters {
  height?: number;
  heightAt?: Record<number, number>;
  widths?: number[];
  themes?: Theme[];
  locales?: string[];
  backdrop?: Backdrop;
  animated?: boolean;
}

interface CsfModuleParameters {
  storycanvas?: CsfStoryParameters;
  [key: string]: unknown;
}

interface CsfStoryObject {
  name?: string;
  storyName?: string;
  args?: Record<string, unknown>;
  render?: (args: any, context: any) => ReactNode;
  decorators?: AnyFn[];
  tags?: string[];
  parameters?: CsfModuleParameters;
}

interface CsfMetaObject extends CsfStoryObject {
  title?: string;
  component?: ComponentType<any>;
  description?: string;
  includeStories?: string[] | RegExp;
  excludeStories?: string[] | RegExp;
}

const NullComponent = () => null;

function slug(input: string): string {
  const s = input
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\uffff]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'story';
}

function matches(rule: string[] | RegExp | undefined, name: string): boolean {
  if (!rule) return false;
  return Array.isArray(rule) ? rule.includes(name) : rule.test(name);
}

function storycanvasParams(p: CsfModuleParameters | undefined): CsfStoryParameters {
  const v = p?.storycanvas;
  return v && typeof v === 'object' ? v : {};
}

function tagsOf(tags: string[] | undefined): string[] {
  return (tags ?? []).filter((t) => typeof t === 'string' && t !== 'autodocs' && t !== 'dev' && t !== 'test');
}

export function csfToMeta(exported: Record<string, unknown>, path: string): StoryMeta | null {
  const meta = exported.default as CsfMetaObject | undefined;
  if (!meta || typeof meta !== 'object') return null;
  const fallbackTitle = path
    .replace(/^.*\//, '')
    .replace(/\.stories\.tsx?$/, '')
    .replace(/[-_]+/g, ' ');
  const title = typeof meta.title === 'string' && meta.title.trim() ? meta.title.trim() : fallbackTitle;
  const metaParams = storycanvasParams(meta.parameters);
  const baseTags = ['csf', ...tagsOf(meta.tags)];
  const parameters = { ...(meta.parameters ?? {}) };
  const variants: VariantSpec<Record<string, unknown>>[] = [];

  for (const [exportName, value] of Object.entries(exported)) {
    if (exportName === 'default') continue;
    if (meta.includeStories && !matches(meta.includeStories, exportName)) continue;
    if (matches(meta.excludeStories, exportName)) continue;
    const isFn = typeof value === 'function';
    const isObj = !!value && typeof value === 'object' && !Array.isArray(value);
    if (!isFn && !isObj) continue;
    // CSF2 は関数 export に args / storyName / parameters 等を付与するため、関数でもプロパティを読む
    const story = value as CsfStoryObject;
    const storyFn = isFn ? (value as AnyFn) : null;
    // 関数 export の .name はビルドツールが付けた値（_c 等）になり得るため、表示名には使わない
    const label = (isFn ? story.storyName : story.name ?? story.storyName) ?? exportName;
    const args = { ...(meta.args ?? {}), ...(story.args ?? {}) };
    const storyParams = storycanvasParams(story.parameters);
    const storyParameters = { ...parameters, ...(story.parameters ?? {}) };
    const decorators = [...(meta.decorators ?? []), ...(story.decorators ?? [])];

    const render = (props: Record<string, unknown>, ctx: StoryContext): ReactNode => {
      const csfCtx = {
        args: props,
        globals: { theme: ctx.theme, width: ctx.width, locale: ctx.locale },
        parameters: storyParameters,
      };
      const Story = (): ReactNode => {
        if (story.render) return story.render(props, csfCtx);
        if (storyFn) return createElement(storyFn as ComponentType<Record<string, unknown>>, props);
        if (meta.render) return meta.render(props, csfCtx);
        if (meta.component) return createElement(meta.component, props);
        return null;
      };
      const wrapped = decorators.reduceRight<() => ReactNode>(
        (inner, dec) => () => dec(() => inner(), csfCtx) as ReactNode,
        () => createElement(Story),
      );
      return createElement(wrapped);
    };

    variants.push({
      id: exportName,
      label,
      props: args,
      tags: tagsOf(story.tags),
      height: storyParams.height,
      animated: storyParams.animated === true,
      render,
    });
  }

  if (variants.length === 0) return null;

  const docsDescription = (meta.parameters as { docs?: { description?: { component?: unknown } } } | undefined)?.docs
    ?.description?.component;
  const description =
    typeof meta.description === 'string'
      ? meta.description
      : typeof docsDescription === 'string'
        ? docsDescription
        : undefined;

  return {
    id: `csf/${slug(title)}`,
    title,
    component: meta.component ?? NullComponent,
    tags: baseTags,
    variants,
    height: metaParams.height ?? DEFAULT_HEIGHT,
    heightAt: metaParams.heightAt,
    widths: metaParams.widths,
    themes: metaParams.themes,
    locales: metaParams.locales,
    backdrop: metaParams.backdrop,
    description,
    sourcePath: path,
  };
}

const modules = import.meta.glob('./**/*.stories.tsx', { eager: true }) as Record<string, Record<string, unknown>>;

export const csfSource: StorySource = {
  id: 'csf',
  collect(): StoryMeta[] {
    const counts = new Map<string, number>();
    const out: StoryMeta[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      const meta = csfToMeta(mod, path);
      if (!meta) {
        console.warn(`[storycanvas] skip invalid CSF module (missing default export or stories): ${path}`);
        continue;
      }
      const seen = counts.get(meta.id) ?? 0;
      counts.set(meta.id, seen + 1);
      if (seen > 0) meta.id = `${meta.id}-${seen + 1}`;
      out.push(meta);
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  },
};
