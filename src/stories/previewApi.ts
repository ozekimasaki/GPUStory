import type { ReactNode } from 'react';
import { normalizePreview, type PreviewAnnotations } from './previewAnnotations.ts';

import { channel, StoryChannel } from './channel.ts';

export { StoryChannel };

export interface AddonDefinition {
  title?: string;
  type?: string;
  render?: (context?: unknown) => ReactNode;
  [key: string]: unknown;
}

const addonDefinitions = new Map<string, AddonDefinition>();
const addonConfig = new Map<string, unknown>();

function addAddon(id: string, definition: AddonDefinition): void {
  addonDefinitions.set(id, { ...(addonDefinitions.get(id) ?? {}), ...definition });
}

export const addons = {
  register(id: string, registerCallback?: (api: { add: typeof addAddon; getChannel: () => StoryChannel }) => void): void {
    if (!addonDefinitions.has(id)) addonDefinitions.set(id, {});
    registerCallback?.({ add: addAddon, getChannel: () => channel });
  },
  add: addAddon,
  getChannel(): StoryChannel {
    return channel;
  },
  setConfig(config: unknown): void {
    addonConfig.set('config', config);
  },
  getConfig(): unknown {
    return addonConfig.get('config');
  },
  getRegistered(): ReadonlyMap<string, AddonDefinition> {
    return addonDefinitions;
  },
};

export const types = Object.freeze({
  TAB: 'tab',
  PANEL: 'panel',
  TOOL: 'tool',
  TOOLBAR: 'toolbar',
  PREVIEW: 'preview',
  NOTES: 'notes',
});

let projectSnapshot: PreviewAnnotations = normalizePreview(null);
const projectListeners = new Set<() => void>();

export function setProjectAnnotations(value: unknown): void {
  projectSnapshot = normalizePreview(value);
  for (const listener of [...projectListeners]) listener();
}

export function getProjectAnnotations(): PreviewAnnotations {
  return projectSnapshot;
}

export function subscribeProjectAnnotations(listener: () => void): () => void {
  projectListeners.add(listener);
  return () => projectListeners.delete(listener);
}

export { useArgs, useGlobals, useLoaderData, useParameter, useStoryContext } from './runtimeContext.tsx';
