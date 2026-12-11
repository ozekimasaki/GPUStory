import type { ReactNode } from 'react';
import { normalizePreview, type PreviewAnnotations } from './previewAnnotations.ts';

type Listener = (...args: unknown[]) => void;

export class StoryChannel {
  private listeners = new Map<string, Set<Listener>>();
  private lastValues = new Map<string, unknown>();

  on(event: string, listener: Listener): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(event, set);
    return () => this.off(event, listener);
  }

  once(event: string, listener: Listener): () => void {
    const wrapped: Listener = (...args) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }

  off(event: string, listener: Listener): void {
    this.listeners.get(event)?.delete(listener);
  }

  removeListener(event: string, listener: Listener): void {
    this.off(event, listener);
  }

  removeAllListeners(event?: string): void {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
  }

  emit(event: string, ...args: unknown[]): void {
    this.lastValues.set(event, args);
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
  }

  last(event: string): unknown {
    return this.lastValues.get(event);
  }

  eventNames(): string[] {
    return [...this.listeners.keys()];
  }
}

const channel = new StoryChannel();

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

export { useArgs, useGlobals, useParameter, useStoryContext } from './runtimeContext.tsx';
