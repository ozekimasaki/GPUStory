import { normalizePreview, type PreviewAnnotations } from './previewAnnotations.ts';

export { StoryChannel } from './channel.ts';
export { addons, getAddonRevision, subscribeAddons, types } from './addonStore.ts';
export type { AddonDefinition, AddonRegisterApi } from './addonStore.ts';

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
export { setStories, getStoryContext } from './previewRuntime.ts';
export { onStoryRender, onGetStoryContext, awaitStoryVisible, isStoryVisible } from './previewEvents.ts';