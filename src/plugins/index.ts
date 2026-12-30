import { builtinPlugins } from './builtin';
import { isPlugin, listPlugins, pluginStore, registerPlugin, unregisterPlugin } from './registry';

export type { PluginActions, PluginContext, PluginIcon, StorycanvasPlugin } from './types';
export { listPlugins, registerPlugin, unregisterPlugin } from './registry';

export const PLUGIN_API_VERSION = 1;

import { externalPlugins as external } from 'virtual:sc-plugin-files';

for (const mod of Object.values(external)) {
  for (const value of Object.values(mod)) if (isPlugin(value)) registerPlugin(value);
}
for (const plugin of builtinPlugins) registerPlugin(plugin);

export const plugins = pluginStore;

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).StoryCanvas = {
    version: PLUGIN_API_VERSION,
    registerPlugin,
    unregisterPlugin,
    listPlugins,
  };
}
