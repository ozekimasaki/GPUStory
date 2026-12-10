// eval_page / eval_node の検証。両方の eval フラグを on、write を off にした独立サーバーで、
// 成功・タイムアウト・フラグ外ツールの拒否を確かめる。失敗は安定コードで判定する。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { callTool, expectErrorCode } from './lib/e2e-kit.mjs';
import { ERROR_CODES } from '../src/core/errors.ts';

const PORT = 5199;

export async function run(ego, _args, opts = {}) {
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const nodePath = opts.node ?? process.execPath;
  const server = await startVite({
    root,
    port: PORT,
    node: nodePath,
    env: { STORYCANVAS_ALLOW_EVAL_PAGE: '1', STORYCANVAS_ALLOW_EVAL_NODE: '1' },
  });
  const { task, page } = await openSpace(ego);
  const client = new Client({ name: 'storycanvas-eval', version: '0.0.1' });
  try {
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    await client.connect(new StdioClientTransport({ command: nodePath, args: [`${root}/mcp/server.mjs`, '--base', server.base] }));
    const call = (name, args = {}) => callTool(client, name, args);

    const checks = {};
    const caps = await call('capabilities');
    const flags = caps.json?.server;
    checks.flags = flags?.evalPage === true && flags?.evalNode === true && flags?.write === false;

    // eval_page の値は二重 JSON。キットが value/json に展開する。
    const pageOk = await call('eval_page', { code: 'const doubled = 21 * 2; return { answer: doubled, keys: Object.keys(window).length > 0 };' });
    checks.pageEval = !pageOk.isError && pageOk.json?.answer === 42 && pageOk.json?.keys === true;

    // 親ページの DOM / localStorage / network には届かない。
    const pageIso = await call('eval_page', {
      code: `
        let parentDoc = 'leak', storage = 'leak', net = 'leak';
        try { if (window.parent.document) parentDoc = 'leak'; } catch { parentDoc = 'blocked'; }
        try { localStorage.getItem('x'); } catch { storage = 'blocked'; }
        try { await fetch(${JSON.stringify(`${server.base}/capabilities`)}); net = 'leak'; } catch { net = 'blocked'; }
        return { origin: location.origin, parentDoc, storage, net };`,
    });
    checks.pageIsolation =
      !pageIso.isError &&
      pageIso.json?.origin === 'null' &&
      pageIso.json?.parentDoc === 'blocked' &&
      pageIso.json?.storage === 'blocked' &&
      pageIso.json?.net === 'blocked';
    if (!checks.pageIsolation) console.log('pageIsolation', pageIso.text.slice(0, 400));

    const pageTimeout = await call('eval_page', { code: 'await new Promise((r) => setTimeout(r, 5000)); return 1;', timeoutMs: 300 });
    await expectErrorCode(pageTimeout, ERROR_CODES.TIMEOUT, { label: 'eval_page timeout' });
    checks.pageTimeout = true;

    // 既定では require / process / fetch が存在しない。
    const nodeIso = await call('eval_node', {
      code: 'return { require: typeof require, process: typeof process, fetch: typeof fetch };',
    });
    checks.nodeIsolation =
      !nodeIso.isError &&
      nodeIso.json?.require === 'undefined' &&
      nodeIso.json?.process === 'undefined' &&
      nodeIso.json?.fetch === 'undefined';
    if (!checks.nodeIsolation) console.log('nodeIsolation', nodeIso.text.slice(0, 400));

    const nodeFsBlocked = await call('eval_node', {
      code: 'const fs = require("node:fs"); return typeof fs.readFileSync;',
    });
    await expectErrorCode(nodeFsBlocked, ERROR_CODES.EXECUTION_FAILED, { label: 'eval_node fs blocked' });
    checks.nodeFsBlocked = true;

    const nodeOk = await call('eval_node', {
      code: 'const fs = require("node:fs"); return { sum: 1 + 2, cwd: process.cwd(), pkg: fs.existsSync("package.json") };',
      allow: ['fs', 'process'],
    });
    checks.nodeEval = !nodeOk.isError && nodeOk.json?.sum === 3 && nodeOk.json?.pkg === true && typeof nodeOk.json?.cwd === 'string';
    if (!checks.nodeEval) console.log('nodeEval', nodeOk.text.slice(0, 400));

    const started = Date.now();
    const nodeTimeout = await call('eval_node', { code: 'while (true) {}', timeoutMs: 1200 });
    const elapsed = Date.now() - started;
    await expectErrorCode(nodeTimeout, ERROR_CODES.TIMEOUT, { label: 'eval_node timeout' });
    checks.nodeTimeout = elapsed < 15000;
    if (!checks.nodeTimeout) console.log('nodeTimeout', elapsed, nodeTimeout.text.slice(0, 300));

    const nodeError = await call('eval_node', { code: 'throw new Error("boom");', timeoutMs: 2000 });
    await expectErrorCode(nodeError, ERROR_CODES.EXECUTION_FAILED, { label: 'eval_node の例外' });
    checks.nodeError = true;

    const write = await call('write_file', { path: 'out/eval-should-not-write.txt', content: 'x' });
    await expectErrorCode(write, ERROR_CODES.DISABLED, { label: 'write_file (write off)' });
    checks.writeStillOff = true;

    await fs.mkdir('/Users/hypersthene/lab/GPUStory-verify', { recursive: true });
    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/eval.png' });
    console.log('EVAL', JSON.stringify({ checks, page: pageOk.text.slice(0, 200), node: nodeOk.text.slice(0, 300) }, null, 2));
    return { ok: Object.values(checks).every(Boolean) };
  } finally {
    try {
      await client.close();
    } catch {
      // 接続前失敗
    }
    await finish(task);
    await server.stop();
  }
}
