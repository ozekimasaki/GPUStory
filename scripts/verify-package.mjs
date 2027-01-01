import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';

const repo = fileURLToPath(new URL('../', import.meta.url));
const out = process.env.STORYCANVAS_VERIFY_OUT ?? path.resolve(repo, '../GPUStory-verify');
await fs.mkdir(out, { recursive: true });
const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', out], { cwd: repo, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }))[0];
assert.equal(packed.files.filter(file => /(^|\/)(\.env(?:\.|$)|\.storycanvas|\.marks|node_modules|\.DS_Store)(\/|$)|agent-token-/.test(file.path)).length, 0);
for (const file of ['runtime/core.mjs', 'runtime/discover.mjs', 'runtime/storybook-config.mjs', 'vite/config.mjs', 'templates/vite.config.ts']) {
  assert.ok(packed.files.some(entry => entry.path === file), `Missing ${file}`);
}
const root = await fs.realpath(await fs.mkdtemp(path.join(out, 'consumer-release-')));
await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'storycanvas-package-consumer', private: true, type: 'module' }));
execFileSync('npm', ['install', '--offline', '--no-audit', '--no-fund', path.join(out, packed.filename)], { cwd: root, stdio: 'inherit' });
const installed = path.join(root, 'node_modules/@maigo999/storycanvas');
const cli = path.join(root, 'node_modules/.bin/storycanvas');
// 5174 がリポジトリの dev サーバーで塞がれていることがあるため、空きポートで起動し
// 実際のバインド先を stdout から拾う（アサーションの内容はポート非依存のまま）。
const net = await import('node:net');
const port = await new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1', () => { const { port: free } = probe.address(); probe.close(() => resolve(free)); });
  probe.on('error', reject);
});
let base = `http://127.0.0.1:${port}`;
const env = { ...process.env, STORYCANVAS_REPO_DIR: root, STORYCANVAS_URL: base, STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1' };
for (const key of ['STORYCANVAS_PROJECT_DIR', 'STORYCANVAS_CONFIG_FILE', 'SC_BASE', 'SC_REFS_JSON']) delete env[key];
const run = (...args) => execFileSync(cli, args, { cwd: root, env, encoding: 'utf8', timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
assert.equal(JSON.parse(run('init')).created, true);
await fs.mkdir(path.join(root, 'src'));
await fs.mkdir(path.join(root, 'public'));
await fs.writeFile(path.join(root, 'index.html'), '<!-- consumer entry -->');
await fs.writeFile(path.join(root, 'public/asset.txt'), 'consumer asset');
await fs.writeFile(path.join(root, 'src/card.stories.tsx'), `import React from 'react';
export default { title: 'Consumer/Release card', args: { label: '出荷検証カード' }, argTypes: { label: { control: 'text' } } };
export const Default = { render: ({ label }) => <section style={{ padding: 24, background: '#f3f4f6', color: '#111827', borderRadius: 12 }}><h2>{label}</h2><p>Clean package installation</p><button type="button" style={{ minHeight: 32 }}>確認する</button></section> };
`);
const checks = { privateFiles: true, installedBinInit: true };
const require = createRequire(path.join(installed, 'package.json'));
const { Client } = await import(pathToFileURL(require.resolve('@modelcontextprotocol/sdk/client/index.js')).href);
const { StdioClientTransport } = await import(pathToFileURL(require.resolve('@modelcontextprotocol/sdk/client/stdio.js')).href);
const client = new Client({ name: 'storycanvas-package-verify', version: '0.0.1' });
const child = spawn(cli, ['dev', '--port', String(port)], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
const closed = once(child, 'exit');
let log = '';
child.stderr.on('data', chunk => { log += chunk; });
try {
  await new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(60000);
    const timedOut = () => reject(new Error('Installed dev startup timed out: ' + log));
    signal.addEventListener('abort', timedOut, { once: true });
    child.once('error', error => { signal.removeEventListener('abort', timedOut); reject(error); });
    child.once('exit', code => { signal.removeEventListener('abort', timedOut); reject(new Error(`Installed dev exited ${code}: ${log}`)); });
    child.stdout.on('data', chunk => {
      log += chunk;
      const m = log.replace(/\x1b\[[0-9;]*m/g, '').match(/127\.0\.0\.1:(\d+)\//);
      if (m) { base = `http://127.0.0.1:${m[1]}`; env.STORYCANVAS_URL = base; signal.removeEventListener('abort', timedOut); resolve(); }
    });
  });
  const html = await fetch(base).then(response => response.text());
  assert.ok(html.includes('__STORYCANVAS_TOKEN__'));
  const entry = html.match(/<script type="module" src="([^"]*src\/main\.tsx)"/);
  assert.ok(entry, 'Missing runtime module entry');
  const module = await fetch(new URL(entry[1], base)).then(response => response.text());
  assert.match(module, /\/deps\/react-dom_client\.js/, 'React DOM must be pre-bundled for browser execution');
  checks.installedBrowserEntry = true;
  assert.equal((await fetch(base + '/__storycanvas/agent/capabilities')).status, 403);
  const token = (await fs.readFile(path.join(root, `.storycanvas/agent-token-${new URL(base).port}`), 'utf8')).trim();
  assert.equal((await fetch(base + '/__storycanvas/agent/capabilities', { headers: { 'x-storycanvas-token': token } })).status, 200);
  assert.equal(await fetch(base + '/asset.txt').then(response => response.text()), 'consumer asset');
  checks.installedDev = checks.authenticatedHttp = checks.consumerAssets = true;
  const contract = JSON.parse(await fs.readFile(path.join(installed, 'contract/tools.json'), 'utf8'));
  assert.equal(JSON.parse(run('tools')).length, contract.toolCount);
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(installed, 'mcp/server.mjs')], cwd: root, env }));
  const tools = (await client.listTools()).tools;
  assert.deepEqual(tools.map(tool => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })),
    contract.tools.map(tool => ({ name: tool.name, description: tool.description, inputSchema: tool.parameters })));
  assert.equal((await client.callTool({ name: 'capabilities', arguments: {} })).isError, false);
  checks.installedMcpSchemas = checks.installedMcpCall = true;
  const spec = { schemaVersion: 1, id: 'gen-package-card', title: 'Package JSON card', height: 180, widths: [360], markup: { tag: 'section', children: [{ tag: 'h2', text: 'Package JSON card' }, { tag: 'p', text: 'Static export verification' }] }, variants: [{ id: 'default', label: 'Default' }] };
  run('create-story', JSON.stringify(spec), '--write');
  run('export-component', spec.id, '--all', '--mode', 'static', '--out', 'out/exports');
  assert.equal((await fs.readdir(path.join(root, 'out/exports', spec.id))).length, 10);
  checks.installedStaticExport = true;
} finally {
  await client.close();
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  await closed;
}
const built = JSON.parse(run('build', '--out', 'catalog', '--base', '/catalog/'));
assert.equal(built.stories, 2);
const html = await fs.readFile(path.join(root, 'catalog/index.html'), 'utf8');
assert.ok(html.includes('/catalog/assets/'));
assert.ok(!html.includes('__STORYCANVAS_TOKEN__') && !html.includes('/@fs/'));
assert.equal(await fs.readFile(path.join(root, 'catalog/404.html'), 'utf8'), html);
assert.equal(await fs.readFile(path.join(root, 'index.html'), 'utf8'), '<!-- consumer entry -->');
assert.equal(await fs.readFile(path.join(root, 'catalog/asset.txt'), 'utf8'), 'consumer asset');
execFileSync(process.execPath, [path.join(installed, 'cli/build-storybook.mjs'), '--out', 'wrapper-catalog'], { cwd: root, env, stdio: 'pipe', timeout: 120000 });
assert.equal(Object.values(JSON.parse(await fs.readFile(path.join(root, 'wrapper-catalog/index.json'), 'utf8')).entries).filter(entry => entry.type === 'story').length, 2);
execFileSync(process.execPath, ['--input-type=module', '-e', 'const m = await import("@maigo999/storycanvas/vite"); if (typeof m.createStorycanvasConfig !== "function") throw new Error("Missing Vite export"); import.meta.resolve("@maigo999/storycanvas/mcp"); import.meta.resolve("@maigo999/storycanvas/package.json");'], { cwd: root, env, stdio: 'pipe' });
checks.installedBuild = checks.buildWrapper = checks.packageExports = checks.staticTokenFree = checks.consumerHtmlPreserved = true;
const result = { ok: true, root, node: process.version, archive: packed.filename, files: packed.entryCount, checks };
await fs.writeFile(path.join(out, 'package-check.json'), JSON.stringify(result, null, 2));
console.log('PACKAGE_RESULT ' + JSON.stringify(result));
