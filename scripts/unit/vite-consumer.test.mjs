import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
const viteUrl = pathToFileURL(require.resolve('vite')).href;
const cli = path.join(repo, 'cli/storycanvas.mjs');
const cliEnv = { ...process.env };
for (const key of ['STORYCANVAS_PROJECT_DIR', 'STORYCANVAS_CONFIG_FILE', 'SC_BASE', 'SC_REFS_JSON']) delete cliEnv[key];

function runCli(root, args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, env: cliEnv, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim());
}

test('CLI init creates only a root-relative config and never overwrites existing configuration', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-init-')));
  try {
    const created = runCli(root, ['init']);
    assert.equal(created.created, true);
    assert.equal(created.root, root);
    assert.deepEqual(await fs.readdir(root), ['storycanvas.config.ts']);
    const config = await fs.readFile(created.configFile, 'utf8');
    assert.match(config, /stories: \['src\//);
    assert.match(config, /staticDirs: \['public'\]/);
    assert.equal(runCli(root, ['init']).created, false);
    assert.equal(await fs.readFile(created.configFile, 'utf8'), config);
    await fs.mkdir(path.join(root, 'nested'));
    assert.equal(runCli(path.join(root, 'nested'), ['init']).root, root);
    for (const args of [['dev', '--port', '0'], ['dev', '--port', 'abc'], ['build', '--out'], ['init', '--root']]) {
      const invalid = spawnSync(process.execPath, [cli, ...args], { cwd: root, env: cliEnv, encoding: 'utf8' });
      assert.equal(invalid.status, 1, `${args}: ${invalid.stderr}`);
      assert.match(invalid.stderr, /requires a value|must be an integer/);
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('CLI init reuses Storybook configuration without creating a standalone config', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-init-existing-')));
  try {
    await fs.mkdir(path.join(root, '.storybook'));
    const file = path.join(root, '.storybook/main.ts');
    const text = 'export default { stories: [] };';
    await fs.writeFile(file, text);
    assert.equal(runCli(root, ['init']).configFile, file);
    assert.equal(await fs.readFile(file, 'utf8'), text);
    assert.deepEqual(await fs.readdir(root), ['.storybook']);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('CLI build and dev honor consumer root, deployment base, assets and private request guard', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-cli-')));
  let child;
  let exited;
  try {
    for (const dir of ['src', 'public', 'node_modules', 'built']) await fs.mkdir(path.join(root, dir));
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'storycanvas-cli-consumer', private: true, type: 'module' }));
    for (const name of ['react', 'react-dom']) {
      await fs.symlink(path.dirname(require.resolve(`${name}/package.json`)), path.join(root, 'node_modules', name), 'dir');
    }
    await fs.writeFile(path.join(root, 'custom.config.ts'), 'export default { stories: ["src/**/*.stories.tsx"], staticDirs: ["public"], base: "/catalog/", viteFinal(config) { return { ...config, server: { ...config.server, watch: null } }; } };');
    await fs.writeFile(path.join(root, 'src/button.stories.tsx'), 'export default { title: "Consumer/Button", render: () => null }; export const Primary = {};');
    await fs.writeFile(path.join(root, 'index.html'), 'consumer application');
    await fs.writeFile(path.join(root, 'public/asset.txt'), 'consumer asset');
    await fs.writeFile(path.join(root, 'public/index.html'), 'not the runtime HTML');
    await fs.writeFile(path.join(root, 'built/keep.txt'), 'existing output');
    const args = ['--root', root, '--config', 'custom.config.ts'];
    const summary = runCli(repo, ['build', ...args, '--out', 'built', '--base', '/deployed/']);
    assert.equal(summary.outDir, path.join(root, 'built'));
    assert.equal(summary.base, '/deployed/');
    assert.equal(summary.stories, 1);
    const html = await fs.readFile(path.join(root, 'built/index.html'), 'utf8');
    assert.match(html, /StoryCanvas/);
    assert.match(html, /\/deployed\/assets\//);
    assert.doesNotMatch(html, /STORYCANVAS_TOKEN|\/@fs\//);
    assert.equal(await fs.readFile(path.join(root, 'built/404.html'), 'utf8'), html);
    assert.equal(await fs.readFile(path.join(root, 'built/keep.txt'), 'utf8'), 'existing output');
    assert.equal(await fs.readFile(path.join(root, 'built/asset.txt'), 'utf8'), 'consumer asset');
    assert.equal(await fs.readFile(path.join(root, 'index.html'), 'utf8'), 'consumer application');
    const index = JSON.parse(await fs.readFile(path.join(root, 'built/index.json'), 'utf8'));
    assert.equal(Object.keys(index.entries).length, 1);
    for (const out of ['.', '..']) {
      const invalid = spawnSync(process.execPath, [cli, 'build', ...args, '--out', out], { cwd: root, env: cliEnv, encoding: 'utf8' });
      assert.equal(invalid.status, 1, invalid.stderr);
      assert.match(invalid.stderr, /project root or its ancestor/);
    }
    const reservation = net.createServer();
    reservation.listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const { port } = reservation.address();
    await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
    // Vite/esbuild は CI=true かつ stdin が ignore のとき依存最適化がハングするため、
    // dev 子プロセスは CI を外して実行する（本テストは消費者 CLI の挙動が対象で、
    // CI 環境そのものは対象外。アサーションは不変）。
    const devEnv = { ...cliEnv, STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1' };
    delete devEnv.CI;
    child = spawn(process.execPath, [cli, 'dev', ...args, '--port', String(port)], { cwd: root,
      env: devEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    exited = once(child, 'exit');
    let output = '';
    let errors = '';
    child.stderr.on('data', data => { errors += data; });
    // CI は依存最適化が遅く、Vite が要求と別のポートに bind することもあるため、
    // 実際に出力された Local URL のポートを拾って待つ（タイムアウトは余裕を持たせる）。
    let actualPort = port;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`dev startup timed out: ${output}\n${errors}`)), 60000);
      child.stdout.on('data', data => {
        output += data;
        // Vite はポートを ANSI bold で囲むため、エスケープを除去してから拾う。
        const plain = output.replace(/\x1b\[[0-9;]*m/g, '');
        const m = plain.match(/127\.0\.0\.1:(\d+)\//);
        if (m) { actualPort = Number(m[1]); clearTimeout(timer); resolve(); }
      });
      child.once('exit', () => { clearTimeout(timer); reject(new Error(`dev exited: ${errors}`)); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
    });
    const base = `http://127.0.0.1:${actualPort}`;
    const response = await fetch(`${base}/catalog/`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /StoryCanvas/);
    const indexResponse = await fetch(`${base}/catalog/index.json`);
    assert.equal(indexResponse.status, 200);
    assert.equal(Object.keys((await indexResponse.json()).entries).length, 1);
    assert.equal(await (await fetch(`${base}/catalog/asset.txt`)).text(), 'consumer asset');
    assert.equal((await fetch(`${base}/__storycanvas/agent/capabilities`)).status, 403);
    const token = (await fs.readFile(path.join(root, '.storycanvas', `agent-token-${actualPort}`), 'utf8')).trim();
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal((await fetch(`${base}/__storycanvas/agent/capabilities`, { headers: { 'x-storycanvas-token': token } })).status, 200);
    const created = await fetch(`${base}/__storycanvas/agent/scaffold/story`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-storycanvas-token': token },
      body: JSON.stringify({ spec: { id: 'gen-consumer', title: 'Consumer/Generated', markup: { tag: 'p', text: 'Generated' }, variants: [{ id: 'default' }] }, mode: 'json' }),
    });
    assert.equal(created.status, 200, await created.text());
    const updatedIndex = await (await fetch(`${base}/catalog/index.json`)).json();
    assert.equal(Object.keys(updatedIndex.entries).length, 2, 'Generated story must appear immediately, even with filesystem watching disabled');
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await exited; }
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('portable Vite loads configured JSON and MDX, respects exclusions and avoids browser plugins in SSR', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-formats-')));
  try {
    for (const dir of ['.storybook', 'src/plugins/external', 'docs', 'node_modules']) await fs.mkdir(path.join(root, dir), { recursive: true });
    for (const name of ['react', 'react-dom']) await fs.symlink(path.dirname(require.resolve(`${name}/package.json`)), path.join(root, 'node_modules', name), 'dir');
    await fs.writeFile(path.join(root, '.storybook/main.ts'), `export default { stories: ['../src/**/*.stories.tsx', '../src/**/*.story.json', '../docs/**/*.docs.mdx', '!../src/excluded.*'] };`);
    const csf = 'export default { title: "Consumer/Button", render: () => null }; export const Primary = {};';
    await fs.writeFile(path.join(root, 'src/button.stories.tsx'), csf);
    await fs.writeFile(path.join(root, 'src/excluded.stories.tsx'), csf.replace('Consumer/Button', 'Excluded/Button'));
    const spec = { id: 'gen-formats', title: 'Consumer/JSON', markup: { tag: 'p', text: 'Hello' }, variants: [{ id: 'default' }] };
    await fs.writeFile(path.join(root, 'src/custom.story.json'), JSON.stringify(spec));
    await fs.writeFile(path.join(root, 'src/excluded.story.json'), JSON.stringify({ ...spec, id: 'gen-excluded' }));
    await fs.writeFile(path.join(root, 'docs/guide.docs.mdx'), '---\ntitle: Consumer/Guide\n---\n# Consumer guide');
    await fs.writeFile(path.join(root, 'src/plugins/external/browser.plugin.tsx'), 'throw new Error("browser-only-plugin executed during SSR"); export default {};');
    await fs.writeFile(path.join(root, 'probe.mjs'), `
import { createServer } from ${JSON.stringify(viteUrl)};
const server = await createServer({ configFile: ${JSON.stringify(path.join(repo, 'vite.config.ts'))}, logLevel: 'error', server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true } });
try {
  const module = await server.ssrLoadModule(${JSON.stringify(path.join(repo, 'src/stories/serverIndex.ts'))});
  console.log(JSON.stringify(module.staticIndex()));
} finally { await server.close(); }
`);
    const result = spawnSync(process.execPath, [path.join(root, 'probe.mjs')], { cwd: root, env: cliEnv, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    const entries = Object.values(JSON.parse(result.stdout.trim()).entries);
    assert.equal(entries.filter(entry => entry.type === 'story').length, 2);
    assert.equal(entries.filter(entry => entry.type === 'docs').length, 1);
    assert.ok(entries.some(entry => entry.title === 'Consumer/JSON'));
    assert.ok(entries.some(entry => entry.title === 'Consumer/Guide'));
    assert.ok(entries.every(entry => !entry.title.includes('Excluded') && entry.id !== 'gen-excluded--default'));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

for (const empty of [false, true]) {
  test(`portable Vite reads ${empty ? 'empty' : 'populated'} consumer configuration without repository stories`, async () => {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-consumer-')));
    try {
      await fs.mkdir(path.join(root, '.storybook'));
      await fs.mkdir(path.join(root, 'src'));
      await fs.mkdir(path.join(root, 'node_modules'));
      for (const name of ['react', 'react-dom']) {
        await fs.symlink(path.dirname(require.resolve(`${name}/package.json`)), path.join(root, 'node_modules', name), 'dir');
      }
      await fs.writeFile(path.join(root, '.storybook', 'patterns.ts'), `export const stories = ${JSON.stringify(empty ? [] : ['../src/**/*.stories.tsx'])};`);
      await fs.writeFile(path.join(root, '.storybook', 'main.ts'), `import { stories } from './patterns.ts'; export default { stories, base: '/catalog/' };`);
      await fs.writeFile(path.join(root, '.storybook', 'preview.ts'), 'export default { globals: { locale: "consumer" } };');
      await fs.writeFile(path.join(root, 'src', 'button.stories.tsx'), 'export default { title: "Consumer/Button", render: () => null }; export const Primary = {};');
      await fs.writeFile(path.join(root, 'index.html'), 'consumer application must not be overwritten');
      await fs.writeFile(path.join(root, 'probe.mjs'), `
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer, build } from ${JSON.stringify(viteUrl)};
const server = await createServer({
  configFile: ${JSON.stringify(path.join(repo, 'vite.config.ts'))},
  logLevel: 'error', server: { middlewareMode: true },
  optimizeDeps: { noDiscovery: true },
});
try {
  const index = await server.ssrLoadModule(${JSON.stringify(path.join(repo, 'src/stories/serverIndex.ts'))});
  const preview = await server.ssrLoadModule(${JSON.stringify(path.join(repo, 'src/stories/previewConfig.ts'))});
  console.log(JSON.stringify({ root: server.config.root, base: server.config.base,
    index: index.staticIndex(), globals: preview.previewAnnotations.globals }));
  if (${!empty}) {
    const dependency = path.resolve('.storybook/patterns.ts');
    if (!server.config.configFileDependencies.includes(dependency)) throw new Error('Main config dependency is not watched: ' + JSON.stringify(server.config.configFileDependencies));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Config change did not restart Vite')), 10000);
      const restart = server.restart.bind(server);
      server.restart = async (...args) => {
        try { await restart(...args); clearTimeout(timer); resolve(); }
        catch (error) { clearTimeout(timer); reject(error); }
      };
      fs.writeFile(dependency, 'export const stories = [];').catch(error => { clearTimeout(timer); reject(error); });
    });
    const updated = await server.ssrLoadModule(${JSON.stringify(path.join(repo, 'src/stories/serverIndex.ts'))});
    if (Object.keys(updated.staticIndex().entries).length !== 0) throw new Error('Restarted Vite kept stale stories');
  }
} finally { await server.close(); }
if (${!empty}) {
  await build({ configFile: ${JSON.stringify(path.join(repo, 'vite.config.ts'))}, logLevel: 'error',
    build: { outDir: 'built', emptyOutDir: true } });
  const html = await fs.readFile('built/index.html', 'utf8');
  if (!html.includes('StoryCanvas') || html.includes('STORYCANVAS_TOKEN') || html.includes('/@fs/')) throw new Error('Invalid built HTML');
  if (await fs.readFile('index.html', 'utf8') !== 'consumer application must not be overwritten') throw new Error('Consumer HTML overwritten');
  const cssFiles = (await fs.readdir('built/assets')).filter(file => file.endsWith('.css'));
  const css = (await Promise.all(cssFiles.map(file => fs.readFile(path.join('built/assets', file), 'utf8')))).join('');
  if (!css.includes('.h-8{') || !css.includes('.min-w-0{')) throw new Error('Missing runtime Tailwind classes');
}
`);
      const result = spawnSync(process.execPath, [path.join(root, 'probe.mjs')], { cwd: root, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, 0, result.stderr);
      const output = JSON.parse(result.stdout.trim());
      assert.equal(output.root, root);
      assert.equal(output.base, '/catalog/');
      assert.deepEqual(output.globals, { locale: 'consumer' });
      const entries = Object.values(output.index.entries);
      assert.equal(entries.length, empty ? 0 : 1);
      if (!empty) assert.equal(entries[0].title, 'Consumer/Button');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
}
