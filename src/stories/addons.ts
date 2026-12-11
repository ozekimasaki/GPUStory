import type { ReactNode } from 'react';
import type { StoryDecorator, StoryParameters } from './types';
import type { PreviewAnnotations } from './previewAnnotations';
import { deepMerge } from './parameters.ts';
import { addons, getAddonRevision, type AddonDefinition } from './addonStore.ts';

/** Storybook の panel render 引数。 */
export interface AddonPanelRenderProps {
  active: boolean;
  key: string;
  storyId: string | null;
  viewMode: 'story' | 'docs';
  parameters?: StoryParameters;
}

export interface AddonPanelEntry {
  id: string;
  /** PanelDock の tab id。Storybook の `panel` URL 値はこの文字列。 */
  tabId: string;
  title: string;
  order: number;
  placement: 'right' | 'bottom';
  render: (props: AddonPanelRenderProps) => ReactNode;
}

export interface AddonToolEntry {
  id: string;
  title: string;
  order: number;
  render: (props: { active: boolean }) => ReactNode;
}

export interface AddonSnapshot {
  revision: number;
  panels: readonly AddonPanelEntry[];
  tools: readonly AddonToolEntry[];
  decorators: readonly StoryDecorator[];
  parameters: StoryParameters;
  annotationTransforms: readonly ((annotations: PreviewAnnotations) => PreviewAnnotations)[];
  skipped: readonly string[];
  /** addons.register に渡された addon id（登録順）。 */
  registered: readonly string[];
}

const skippedPresets: string[] = [];

export function addonTabId(id: string): `addon:${string}` {
  return `addon:${id}`;
}

export function isAddonTabId(value: string): value is `addon:${string}` {
  return value.startsWith('addon:');
}

function orderOf(definition: AddonDefinition, fallback: number): number {
  return typeof definition.order === 'number' ? definition.order : fallback;
}

/**
 * 登録済み addon を StoryCanvas の意味に変換する。
 * panel/tool は manager UI、decorator/parameters は preview 注釈に合流する。
 */
export function getAddonSnapshot(): AddonSnapshot {
  const panels: AddonPanelEntry[] = [];
  const tools: AddonToolEntry[] = [];
  const decorators: StoryDecorator[] = [];
  const parameterSources: StoryParameters[] = [];
  const annotationTransforms: ((annotations: PreviewAnnotations) => PreviewAnnotations)[] = [];
  let index = 0;

  for (const [id, definition] of addons.getRegistered()) {
    index += 1;
    if (definition.type === 'panel' && typeof definition.render === 'function') {
      panels.push({
        id,
        tabId: addonTabId(id),
        title: typeof definition.title === 'string' && definition.title ? definition.title : id,
        order: orderOf(definition, 1000 + index),
        placement: definition.placement === 'right' ? 'right' : 'bottom',
        render: definition.render as AddonPanelEntry['render'],
      });
    } else if ((definition.type === 'tool' || definition.type === 'toolbar') && typeof definition.render === 'function') {
      tools.push({
        id,
        title: typeof definition.title === 'string' && definition.title ? definition.title : id,
        order: orderOf(definition, 1000 + index),
        render: definition.render as AddonToolEntry['render'],
      });
    } else if (definition.type === 'decorator' && typeof definition.decorator === 'function') {
      decorators.push(definition.decorator as StoryDecorator);
    } else if (definition.type === 'parameters' && definition.parameters && typeof definition.parameters === 'object') {
      parameterSources.push(deepMerge(definition.parameters as StoryParameters));
    } else if (definition.type === 'annotations' && typeof definition.previewAnnotations === 'function') {
      annotationTransforms.push(definition.previewAnnotations as (annotations: PreviewAnnotations) => PreviewAnnotations);
    }
  }

  panels.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  tools.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  return {
    revision: getAddonRevision(),
    panels,
    tools,
    decorators,
    parameters: deepMerge<StoryParameters>(...parameterSources),
    annotationTransforms,
    skipped: [...skippedPresets],
    registered: addons.experimental_getRegisteredAddons(),
  };
}

/** addon がプレビューへ寄与する注釈。Storybook preset は preview より先に合成する。 */
export function addonPreviewAnnotations(snapshot: AddonSnapshot = getAddonSnapshot()): PreviewAnnotations {
  return {
    parameters: snapshot.parameters,
    decorators: snapshot.decorators,
  };
}

/** Storybook addon の宣言を register/add/addDecorator/addParameters へ変換する。 */
export interface AddonSpec {
  id: string;
  title?: string;
  panel?: Partial<AddonPanelEntry> & { render: AddonPanelEntry['render'] };
  tool?: Partial<AddonToolEntry> & { render: AddonToolEntry['render'] };
  decorators?: readonly StoryDecorator[];
  parameters?: StoryParameters;
  previewAnnotations?: (annotations: PreviewAnnotations) => PreviewAnnotations;
}

export function defineAddon(spec: AddonSpec): string {
  addons.register(spec.id, (api) => {
    if (spec.panel) {
      api.add(`${spec.id}/panel`, {
        type: 'panel',
        title: spec.panel.title ?? spec.title ?? spec.id,
        order: spec.panel.order,
        placement: spec.panel.placement,
        render: spec.panel.render,
      });
    }
    if (spec.tool) {
      api.add(`${spec.id}/tool`, {
        type: 'tool',
        title: spec.tool.title ?? spec.title ?? spec.id,
        order: spec.tool.order,
        render: spec.tool.render,
      });
    }
    for (const decorator of spec.decorators ?? []) api.addDecorator({ decorator });
    if (spec.parameters) api.addParameters(spec.parameters);
    if (spec.previewAnnotations) {
      api.add(`${spec.id}/annotations`, { type: 'annotations', previewAnnotations: spec.previewAnnotations });
    }
  });
  return spec.id;
}

/**
 * Storybook preset の部分集合を登録する。
 * addons の文字列（npm パッケージ名）はブラウザ内で解決できないため skipped に残す。
 */
export interface AddonPresetSpec {
  id: string;
  title?: string;
  addons?: readonly (AddonSpec | string)[];
  decorators?: readonly StoryDecorator[];
  parameters?: StoryParameters;
  previewAnnotations?: (annotations: PreviewAnnotations) => PreviewAnnotations;
}

export function applyAddonPreset(preset: AddonPresetSpec): { registered: string[]; skipped: string[] } {
  const registered: string[] = [];
  const skipped: string[] = [];
  for (const entry of preset.addons ?? []) {
    if (typeof entry === 'string') {
      skipped.push(entry);
      skippedPresets.push(entry);
      continue;
    }
    defineAddon(entry);
    registered.push(entry.id);
  }
  if (preset.decorators?.length || preset.parameters || preset.previewAnnotations) {
    defineAddon({
      id: preset.id,
      title: preset.title,
      decorators: preset.decorators,
      parameters: preset.parameters,
      previewAnnotations: preset.previewAnnotations,
    });
    registered.push(preset.id);
  }
  return { registered, skipped };
}
