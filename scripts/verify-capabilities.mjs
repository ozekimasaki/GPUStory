// 能力ハンドシェイクの検証（ego lite）。フラグを全て off にした独立 dev サーバーで
// /capabilities の形・デフォルト無効・ページの kind 広告・旧 protocol の拒否を見る。
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openSpace, finish, gotoReady, sleep } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { AGENT_PROTOCOL } from '../src/core/protocol.ts';
import { TOOLS } from '../src/core/tools.ts';

const PORT = 5197;
const NEW_TOOLS = [
  'stories',
  'select_story',
  'export_component',
  'eval_page',
  'capabilities',
  'create_story',
  'add_story_variant',
  'create_component',
  'edit_generated_file',
  'export_to_files',
  'capture_to_file',
  'write_file',
  'eval_node',
];
const OLD_TOOLS = [
  'center_cell',
  'focus_cell',
  'move_cell',
  'add_instances',
  'add_mark',
  'set_filter',
  'describe_canvas',
  'view',
  'find',
  'capture',
  'marks',
  'unmark',
  'resolve',
  'export',
  'pr_comment',
];

export async function run(ego, _args, opts = {}) {
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const server = await startVite({ root, port: PORT, env: {}, node: opts.node });
  const { task, page } = await openSpace(ego);
  try {
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    const api = `${server.base}/__storycanvas/agent`;
    const waitFor = async (fn, ms, label) => {
      const until = Date.now() + ms;
      for (;;) {
        const value = await fn();
        if (value) return value;
        if (Date.now() > until) throw new Error(`timeout: ${label}`);
        await sleep(250);
      }
    };
    const caps = await waitFor(
      async () => {
        const r = await fetch(`${api}/capabilities`);
        if (!r.ok) return null;
        const body = await r.json();
        return body.page ? body : null;
      },
      15000,
      'page capabilities',
    );

    const flags = caps.server;
    const pageCaps = caps.page;
    const names = TOOLS.map((t) => t.name);
    const checks = {
      protocol: caps.protocol === AGENT_PROTOCOL && AGENT_PROTOCOL === 2,
      flagsOff: ['write', 'scaffold', 'codeGen', 'evalPage', 'evalNode'].every((k) => flags[k] === false),
      roots: Array.isArray(flags.roots) && flags.roots.includes('out'),
      exportDir: typeof flags.exportDir === 'string' && flags.exportDir.length > 0,
      pageKinds: Array.isArray(pageCaps.kinds) && ['tool', 'eval', 'mark:add'].every((k) => pageCaps.kinds.includes(k)),
      pageBuild: pageCaps.hasExportBuild === true,
      oldTools: OLD_TOOLS.every((n) => names.includes(n)),
      newTools: NEW_TOOLS.every((n) => names.includes(n)),
      toolCount: names.length === OLD_TOOLS.length + NEW_TOOLS.length,
      unique: new Set(names).size === names.length,
    };

    // 旧 protocol のページは受け付けない（fail closed）。
    const stale = await fetch(`${api}/page-capabilities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: 1, kinds: ['tool'], hasExportBuild: false }),
    });
    checks.staleProtocolRejected = stale.status === 409;

    // 許可外 Origin からの書き込み系は拒否。
    const evil = await fetch(`${api}/files/write`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ path: 'out/x.txt', content: 'x' }),
    });
    const evilBody = await evil.json().catch(() => ({}));
    checks.originRejected = evil.status === 403 && /Origin/.test(evilBody.error ?? '');

    // フラグ off では書き込みも eval も 403。
    const write = await fetch(`${api}/files/write`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: 'out/x.txt', content: 'x' }),
    });
    const writeBody = await write.json().catch(() => ({}));
    checks.writeOff = write.status === 403 && /ALLOW_WRITE/.test(writeBody.error ?? '');
    const evalr = await fetch(`${api}/eval`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'return 1' }),
    });
    const evalBody = await evalr.json().catch(() => ({}));
    checks.evalOff = evalr.status === 403 && /ALLOW_EVAL_NODE/.test(evalBody.error ?? '');

    await fs.mkdir('/Users/hypersthene/lab/GPUStory-verify', { recursive: true });
    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/capabilities.png' });
    console.log('CAPABILITIES', JSON.stringify({ flags, pageCaps, checks }, null, 2));
    return { ok: Object.values(checks).every(Boolean) };
  } finally {
    await finish(task);
    await server.stop();
  }
}
