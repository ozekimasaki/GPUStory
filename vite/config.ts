import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfigFromFile, searchForWorkspaceRoot, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { discoverConfig } from '../src/config/discover.ts';
import { normalizeMainConfig, type MainConfigInput } from '../src/storybook/config.ts';
import { storycanvasPlugin } from './index.ts';
import { prepareTokenDirectory } from './private-storage.ts';

const runtimeRoot = fileURLToPath(new URL('../', import.meta.url));

function runtimeEntryPlugin(root: string, configDependencies: string[]): Plugin {
  const entry = path.join(root, 'index.html');
  const readHtml = () => fs.readFile(path.join(runtimeRoot, 'index.html'), 'utf8');
  return {
    name: 'storycanvas-runtime-entry',
    enforce: 'pre',
    configResolved(config) {
      config.configFileDependencies.push(...configDependencies.map(file => path.resolve(file).split(path.sep).join('/')));
    },
    resolveId(id) {
      if (id === entry) return entry;
      return null;
    },
    load(id) {
      if (id === entry) return readHtml();
      return null;
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const source = `/@fs/${path.join(runtimeRoot, 'src/main.tsx').split(path.sep).join('/')}`;
        return html.replace('src="/src/main.tsx"', `src="${source}"`);
      },
    },
    configureServer(server) {
      return () => {
        server.middlewares.use((req, res, next) => {
          const url = (req.url ?? '/').split('?')[0];
          if (req.method !== 'GET' || (url !== '/' && url !== '/index.html' && !req.headers.accept?.includes('text/html'))) return next();
          void readHtml().then(html => server.transformIndexHtml(req.originalUrl ?? req.url ?? '/', html))
            .then(html => {
              res.setHeader('content-type', 'text/html; charset=utf-8');
              res.setHeader('cache-control', 'no-store');
              res.end(html);
            }).catch(next);
        });
      };
    },
  };
}

export async function createStorycanvasConfig({
  cwd = process.cwd(), configFile, command = 'serve', port = 5174,
}: {
  cwd?: string;
  configFile?: string;
  command?: 'serve' | 'build';
  port?: number;
} = {}): Promise<UserConfig> {
  const discovered = await discoverConfig({ cwd, configFile });
  if (!discovered) throw new Error('No StoryCanvas configuration found. Add storycanvas.config.ts or .storybook/main.ts.');
  if (command !== 'build') prepareTokenDirectory(path.join(discovered.root, '.storycanvas'));
  const loaded = await loadConfigFromFile({ command, mode: command === 'build' ? 'production' : 'development' }, discovered.configFile, discovered.root);
  if (!loaded) throw new Error(`Could not load StoryCanvas configuration: ${discovered.configFile}`);
  const input = loaded.config as MainConfigInput;
  const mainConfig = normalizeMainConfig(input, discovered);
  const base: UserConfig = {
    root: discovered.root,
    base: mainConfig.base,
    appType: 'custom',
    publicDir: path.join(runtimeRoot, 'public'),
    cacheDir: path.join(discovered.root, 'node_modules/.vite-storycanvas'),
    optimizeDeps: { entries: [path.join(runtimeRoot, 'src/main.tsx')] },
    plugins: [react(), tailwindcss(), ...storycanvasPlugin({ mainConfig }), runtimeEntryPlugin(discovered.root, [loaded.path, ...loaded.dependencies])],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        'storybook/preview-api': path.join(runtimeRoot, 'src/stories/previewApi.ts'),
        'storybook/test': path.join(runtimeRoot, 'src/stories/testApi.ts'),
      },
    },
    server: {
      host: '127.0.0.1', port, strictPort: true,
      fs: { allow: [searchForWorkspaceRoot(discovered.root), runtimeRoot] },
    },
    build: { rollupOptions: { input: path.join(discovered.root, 'index.html') } },
  };
  const final = input.viteFinal ? await input.viteFinal(base, {
    configType: command === 'build' ? 'PRODUCTION' : 'DEVELOPMENT',
  }) : base;
  return { ...final, root: discovered.root, server: { ...final.server, host: '127.0.0.1', port, strictPort: true } };
}
