import type { ReactNode } from 'react';
import { channel, StoryChannel } from './channel.ts';

/** Storybook manager-api の addon 定義。render/decorator は type ごとに解釈する。 */
export interface AddonDefinition {
  title?: string;
  type?: string;
  render?: (props: any) => ReactNode;
  /** type: 'decorator' の本体。preview の decorator と同じ形。 */
  decorator?: (story: () => ReactNode, context: any) => ReactNode;
  /** type: 'parameters' の寄与。 */
  parameters?: Record<string, unknown>;
  /** type: 'annotations' の変換。previewAnnotations 相当。 */
  previewAnnotations?: (annotations: any) => any;
  order?: number;
  placement?: string;
  paramKey?: string;
  [key: string]: unknown;
}

const addonDefinitions = new Map<string, AddonDefinition>();
const addonConfig = new Map<string, unknown>();
let addonRevision = 0;
let addonSeq = 0;
const addonListeners = new Set<() => void>();

function notifyAddons(): void {
  addonRevision += 1;
  for (const listener of [...addonListeners]) listener();
}

function addAddon(id: string, definition: AddonDefinition): void {
  addonDefinitions.set(id, { ...(addonDefinitions.get(id) ?? {}), ...definition });
  notifyAddons();
}

export interface AddonRegisterApi {
  add: typeof addAddon;
  getChannel: () => StoryChannel;
  /** Storybook addon preset の previewAnnotations 相当。適用前に注釈を変換する。 */
  addDecorator: (decorator: AddonDefinition | ((story: () => ReactNode, context: any) => ReactNode)) => void;
  addParameters: (parameters: Record<string, unknown>) => void;
}

export const addons = {
  register(id: string, registerCallback?: (api: AddonRegisterApi) => void): void {
    if (!addonDefinitions.has(id)) addonDefinitions.set(id, {});
    addonSeq += 1;
    const seq = addonSeq;
    registerCallback?.({
      add: addAddon,
      getChannel: () => channel,
      addDecorator: (decorator) => {
        const definition = typeof decorator === 'function' ? { decorator } : decorator;
        addAddon(`${id}/decorator:${seq}`, { type: 'decorator', ...definition });
      },
      addParameters: (parameters) => addAddon(`${id}/parameters:${seq}`, { type: 'parameters', parameters }),
    });
    notifyAddons();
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
  /** manager-api 互換。type を渡すと該当する addon だけ返す。 */
  getElements(type?: string): Array<AddonDefinition & { id: string }> {
    return [...addonDefinitions.entries()]
      .filter(([, definition]) => !type || definition.type === type)
      .map(([id, definition]) => ({ id, ...definition }));
  },
  experimental_getRegisteredAddons(): string[] {
    return [...addonDefinitions.keys()];
  },
};

export function subscribeAddons(listener: () => void): () => void {
  addonListeners.add(listener);
  return () => addonListeners.delete(listener);
}

export function getAddonRevision(): number {
  return addonRevision;
}

export const types = Object.freeze({
  TAB: 'tab',
  PANEL: 'panel',
  TOOL: 'tool',
  TOOLBAR: 'toolbar',
  PREVIEW: 'preview',
  NOTES: 'notes',
});
