import type { StorycanvasPlugin } from './types';

const plugins = new Map<string, StorycanvasPlugin>();
const listeners = new Set<() => void>();
let snapshot: readonly StorycanvasPlugin[] = [];

function publish(): void {
  snapshot = [...plugins.values()].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.title.localeCompare(b.title),
  );
  for (const fn of listeners) fn();
}

export function isPlugin(value: unknown): value is StorycanvasPlugin {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<StorycanvasPlugin>;
  if (typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,31}$/.test(p.id)) return false;
  if (typeof p.title !== 'string' || !p.title) return false;
  if (p.render !== undefined && typeof p.render !== 'function') return false;
  if (p.onActivate !== undefined && typeof p.onActivate !== 'function') return false;
  return true;
}

export function registerPlugin(plugin: StorycanvasPlugin): void {
  if (!isPlugin(plugin)) throw new Error('invalid plugin: id は [a-z0-9-]{2,32}、title は必須');
  plugins.set(plugin.id, plugin);
  publish();
}

export function unregisterPlugin(id: string): boolean {
  const removed = plugins.delete(id);
  if (removed) publish();
  return removed;
}

export function listPlugins(): readonly StorycanvasPlugin[] {
  return snapshot;
}

export const pluginStore = {
  getSnapshot: (): readonly StorycanvasPlugin[] => snapshot,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
