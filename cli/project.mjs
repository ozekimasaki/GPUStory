import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverConfig } from '../runtime/discover.mjs';
import { normalizeMainConfig } from '../runtime/storybook-config.mjs';

const template = fileURLToPath(new URL('../templates/vite.config.ts', import.meta.url));
const serverIndex = fileURLToPath(new URL('../src/stories/serverIndex.ts', import.meta.url));

export async function initProject({ cwd = process.cwd() } = {}) {
  const existing = await discoverConfig({ cwd });
  if (existing) return { ...existing, created: false };
  const root = path.resolve(cwd);
  const configFile = path.join(root, 'storycanvas.config.ts');
  await fs.writeFile(configFile, `export default {
  stories: ['src/**/*.story.tsx', 'src/**/*.stories.tsx', 'src/**/*.story.json', 'src/**/*.docs.mdx'],
  staticDirs: ['public'],
};
`, { flag: 'wx' });
  return { root, configDir: root, configFile, created: true };
}

function projectOptions({ cwd = process.cwd(), configFile } = {}) {
  process.env.STORYCANVAS_PROJECT_DIR = path.resolve(cwd);
  if (configFile !== undefined) process.env.STORYCANVAS_CONFIG_FILE = path.resolve(cwd, configFile);
  else delete process.env.STORYCANVAS_CONFIG_FILE;
  return { configFile: template };
}

export async function devProject({ cwd, configFile, port = 5174 } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be an integer from 1 to 65535.');
  const { createServer } = await import('vite');
  const server = await createServer({
    ...projectOptions({ cwd, configFile }),
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  try {
    await server.listen();
    server.printUrls();
    return server;
  } catch (error) {
    await server.close();
    throw error;
  }
}

export async function buildProject({ cwd = process.cwd(), configFile, outDir = 'storybook-static', base } = {}) {
  const discovered = await discoverConfig({ cwd, configFile });
  if (!discovered) throw new Error('No StoryCanvas configuration found. Run storycanvas init first.');
  const destination = path.resolve(discovered.root, outDir);
  if (destination === discovered.root || discovered.root.startsWith(destination + path.sep)) throw new Error('--out must not be the project root or its ancestor.');
  const { build, createServer, loadConfigFromFile } = await import('vite');
  const options = projectOptions({ cwd, configFile });
  if (base !== undefined) process.env.SC_BASE = base;
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, discovered.configFile, discovered.root);
  if (!loaded) throw new Error(`Could not load configuration: ${discovered.configFile}`);
  const mainConfig = normalizeMainConfig(loaded.config, discovered);
  await build({ ...options, logLevel: 'warn', build: { outDir: destination, emptyOutDir: false } });
  const html = await fs.readFile(path.join(destination, 'index.html'), 'utf8');
  const server = await createServer({
    ...options, logLevel: 'error', server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  let index;
  try {
    const module = await server.ssrLoadModule(serverIndex);
    index = module.staticIndex();
  } finally {
    await server.close();
  }
  for (const dir of mainConfig.staticDirs) {
    try {
      await fs.cp(dir, destination, { recursive: true });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  await fs.writeFile(path.join(destination, 'index.html'), html);
  await fs.writeFile(path.join(destination, '404.html'), html);
  await fs.writeFile(path.join(destination, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  const entries = Object.values(index.entries);
  return {
    outDir: destination, base: mainConfig.base,
    stories: entries.filter(entry => entry.type === 'story').length,
    docs: entries.filter(entry => entry.type === 'docs').length,
    staticDirs: mainConfig.staticDirs.map(dir => path.relative(discovered.root, dir)),
    index: path.relative(discovered.root, path.join(destination, 'index.json')),
  };
}
