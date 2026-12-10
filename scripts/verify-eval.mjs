// eval_page / eval_node の検証。両方の eval フラグを on、write を off にした独立サーバーで、
// 成功・タイムアウト・フラグ外ツールの拒否を確かめる。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';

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
    const call = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      const text = r.content.find((c) => c.type === 'text')?.text ?? '';
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // テキストのまま
      }
      return { isError: r.isError === true, text, json };
    };

    const checks = {};
    const caps = await call('capabilities');
    checks.flags = caps.json?.server?.evalPage === true && caps.json?.server?.evalNode === true && caps.json?.server?.write === false;

    const pageOk = await call('eval_page', { code: 'const doubled = 21 * 2; return { answer: doubled, keys: Object.keys(window).length > 0 };' });
    checks.pageEval = !pageOk.isError && pageOk.json?.ok === true && pageOk.json?.value?.includes('42');

    const pageTimeout = await call('eval_page', { code: 'await new Promise((r) => setTimeout(r, 5000)); return 1;', timeoutMs: 300 });
    checks.pageTimeout = pageTimeout.isError && pageTimeout.json?.ok === false && /timeout/.test(pageTimeout.json?.error ?? '');

    const nodeOk = await call('eval_node', { code: 'const fs = require("node:fs"); return { sum: 1 + 2, cwd: process.cwd(), pkg: fs.existsSync("package.json") };' });
    checks.nodeEval = !nodeOk.isError && nodeOk.json?.ok === true && nodeOk.json?.value?.includes('"sum":3') && nodeOk.json?.value?.includes('"pkg":true');

    const started = Date.now();
    const nodeTimeout = await call('eval_node', { code: 'while (true) {}', timeoutMs: 1200 });
    const elapsed = Date.now() - started;
    checks.nodeTimeout = nodeTimeout.isError && nodeTimeout.json?.ok === false && elapsed < 15000;
    if (!checks.nodeTimeout) console.log('nodeTimeout', elapsed, nodeTimeout.text.slice(0, 300));

    const write = await call('write_file', { path: 'out/eval-should-not-write.txt', content: 'x' });
    checks.writeStillOff = write.isError && /ALLOW_WRITE/.test(write.text);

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
