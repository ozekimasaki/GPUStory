#!/usr/bin/env node
// `storybook build` 相当。Vite build → SSR で index.json → staticDirs のコピー → SPA fallback。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const base = argValue('--base');
if (base) process.env.SC_BASE = base;
const outDir = path.resolve(root, argValue('--out') ?? 'storybook-static');

const { build, createServer } = await import('vite');
const { normalizeMainConfig } = await import('../src/storybook/config.ts');
const mainInput = (await import('../.storybook/main.ts')).default;

const mainConfig = normalizeMainConfig(mainInput, { configDir: path.join(root, '.storybook'), root });

await fs.rm(outDir, { recursive: true, force: true });
await build({
  root,
  configFile: path.join(root, 'vite.config.ts'),
  logLevel: 'warn',
  cacheDir: path.join(os.tmpdir(), 'storycanvas-storybook-build-cache'),
  build: { outDir, emptyOutDir: true },
});

// ブラウザを起動せず、Vite の SSR で loader を評価して index.json を作る。
const server = await createServer({
  root,
  configFile: path.join(root, 'vite.config.ts'),
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
  cacheDir: path.join(os.tmpdir(), 'storycanvas-storybook-ssr-cache'),
  optimizeDeps: { noDiscovery: true },
});
let index;
try {
  const mod = await server.ssrLoadModule('/src/stories/serverIndex.ts');
  index = mod.staticIndex();
} finally {
  await server.close();
}
await fs.writeFile(path.join(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);

for (const dir of mainConfig.staticDirs) {
  await fs.cp(dir, outDir, { recursive: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

// 静的ホストの SPA fallback（deep link 用）。多くのホストは 404.html を返す。
const html = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
await fs.writeFile(path.join(outDir, '404.html'), html);

const entries = Object.values(index.entries);
const summary = {
  outDir,
  base: mainConfig.base,
  stories: entries.filter((entry) => entry.type === 'story').length,
  docs: entries.filter((entry) => entry.type === 'docs').length,
  staticDirs: mainConfig.staticDirs.map((dir) => path.relative(root, dir)),
  index: path.relative(root, path.join(outDir, 'index.json')),
};
console.log(JSON.stringify(summary, null, 2));