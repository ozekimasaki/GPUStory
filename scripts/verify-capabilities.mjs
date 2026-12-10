// 能力ハンドシェイクの検証（ego lite）。フラグを全て off にした独立 dev サーバーで
// /capabilities の形・デフォルト無効・ページの kind 広告・旧 protocol の拒否を見る。
// ツール一覧は contract/tools.json（mcpToolSpecs から生成）を参照し、ハードコードしない。
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { AGENT_PROTOCOL } from '../src/core/protocol.ts';
import { TOOLS, mcpToolSpecs } from '../src/core/tools.ts';
import { ERROR_CODES } from '../src/core/errors.ts';

const PORT = 5197;

/** 失敗コード付きの REST 呼び出し。 */
async function rest(url, init) {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => null);
  return { status: r.status, body, result: { ok: r.ok, isError: !r.ok, code: body?.code, text: body?.error ?? '' } };
}

export async function run(ego, _args, opts = {}) {
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contract = JSON.parse(readFileSync(path.join(root, 'contract', 'tools.json'), 'utf8'));
  const server = await startVite({ root, port: PORT, env: {}, node: opts.node });
  const { task, page } = await openSpace(ego);
  try {
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    const api = `${server.base}/__storycanvas/agent`;
    const caps = await waitFor(
      async () => {
        const r = await fetch(`${api}/capabilities`);
        if (!r.ok) return null;
        const body = await r.json();
        return body.page ? body : null;
      },
      { timeout: 15000, label: 'page capabilities（タブの接続）' },
    );

    const flags = caps.server;
    const pageCaps = caps.page;
    const names = mcpToolSpecs().map((t) => t.name);
    const contractNames = contract.tools.map((t) => t.name);
    const checks = {
      protocol: caps.protocol === AGENT_PROTOCOL && AGENT_PROTOCOL === contract.protocol,
      flagsOff: ['write', 'scaffold', 'codeGen', 'evalPage', 'evalNode'].every((k) => flags[k] === false),
      roots: Array.isArray(flags.roots) && flags.roots.includes('out'),
      exportDir: typeof flags.exportDir === 'string' && flags.exportDir.length > 0,
      pageKinds: Array.isArray(pageCaps.kinds) && ['tool', 'eval', 'mark:add'].every((k) => pageCaps.kinds.includes(k)),
      pageBuild: pageCaps.hasExportBuild === true,
      contractCount: contract.toolCount === contractNames.length && contract.toolCount > 0,
      runtimeMatchesContract: names.length === contractNames.length && names.every((n, i) => n === contractNames[i]),
      unique: new Set(names).size === names.length,
      alias: names.includes('mark') && TOOLS.some((t) => t.name === 'add_mark'),
    };

    // 旧 protocol のページは受け付けない（fail closed）。
    const stale = await rest(`${api}/page-capabilities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: contract.protocol - 1, kinds: ['tool'], hasExportBuild: false }),
    });
    checks.staleProtocolRejected = stale.status === 409 && stale.result.code === ERROR_CODES.UNSUPPORTED_PROTOCOL;

    // 許可外 Origin からの書き込み系は拒否。
    const evil = await rest(`${api}/files/write`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ path: 'out/x.txt', content: 'x' }),
    });
    checks.originRejected = evil.status === 403 && evil.result.code === ERROR_CODES.FORBIDDEN_ORIGIN;

    // フラグ off では書き込みも eval も 403（E_DISABLED）。
    const write = await rest(`${api}/files/write`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: 'out/x.txt', content: 'x' }),
    });
    checks.writeOff = write.status === 403 && write.result.code === ERROR_CODES.DISABLED;
    const evalr = await rest(`${api}/eval`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'return 1' }),
    });
    checks.evalOff = evalr.status === 403 && evalr.result.code === ERROR_CODES.DISABLED;

    await fs.mkdir('/Users/hypersthene/lab/GPUStory-verify', { recursive: true });
    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/capabilities.png' });
    console.log('CAPABILITIES', JSON.stringify({ flags, pageCaps, checks }, null, 2));
    return { ok: Object.values(checks).every(Boolean) };
  } finally {
    await finish(task);
    await server.stop();
  }
}
