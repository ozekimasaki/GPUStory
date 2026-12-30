// 深い階層の story テキストが view / find に現れ、その id で注釈を置けることを
// ego lite で検証する。dev サーバーはテスト専用ポートで起動する。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite, verifyFetch } from './lib/verify-server.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5210;
const BASE = `http://localhost:${PORT}`;
const { dispatch } = await import('../src/core/index.ts');

const parse = (result) => (result.ok ? JSON.parse(result.text) : null);

export async function run(ego, _args, opts = {}) {
  const server = await startVite({ root, port: PORT, node: opts.node });
  const caps = createServerCaps({ base: BASE, repoDir: root });
  const env = createToolEnv(caps);
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  let task;
  let markId = null;
  try {
    const opened = await openSpace(ego, 'storycanvas view text verify');
    task = opened.task;
    const { page } = opened;
    await gotoReady(page, `${BASE}/?mode=dom&force=1`, { settle: 1200 });

    await dispatch('set_filter', { query: 'demo/locale', tags: [] }, env);
    await waitFor(async () => {
      const r = await dispatch('view', {}, env);
      return parse(r)?.view?.length > 0;
    }, { label: 'view:ready', timeout: 15000 });

    const sentinel = 'ロケール軸';
    const found = await waitFor(async () => {
      const r = await dispatch('find', { query: sentinel, limit: 5 }, env);
      return parse(r)?.hits?.find((h) => h.text?.includes(sentinel)) ?? null;
    }, { label: `find:${sentinel}`, timeout: 15000 });
    check('find:inner-text', !!found, found ? `${found.tag} ${found.id}` : 'not found');

    const viewResult = parse(await dispatch('view', {}, env));
    check('view:node-count', viewResult?.nodeCount >= 8, viewResult?.nodeCount);
    check('view:not-truncated', viewResult?.truncated === false, viewResult?.truncated);

    if (found) {
      const added = parse(await dispatch('add_mark', { kind: 'note', target: found.id, text: 'view text check' }, env));
      markId = added?.id ?? null;
      check('mark:add', !!markId, added ? JSON.stringify(added) : 'no result');
    }

    if (markId) {
      const saved = await waitFor(async () => {
        const r = await verifyFetch(`${BASE}/__storycanvas/agent/marks`);
        if (!r.ok) return null;
        const body = await r.json();
        return body.marks?.find((m) => m.id === markId) ?? null;
      }, { label: 'mark:persisted', timeout: 10000 });
      check('mark:target-key', typeof saved?.targetKey === 'string' && saved.targetKey.includes('demo/locale'), saved?.targetKey);
      check('mark:target-path', Array.isArray(saved?.targetPath), JSON.stringify(saved?.targetPath));

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction('typeof window.__scMountMs === "number"', undefined, { timeout: 120000 });
      await waitFor(async () => {
        const count = await page.evaluate(() => window.__scMarks?.count?.() ?? 0);
        return count > 0;
      }, { label: 'mark:restored', timeout: 15000 });
      check('mark:restored', true, null);
    }

    await fs.mkdir('/tmp/gpustory-view-text', { recursive: true });
    await page.screenshot({ path: '/tmp/gpustory-view-text/view-text.png' });
    console.log('CHECKS ' + JSON.stringify(out.checks, null, 2));
    console.log('ERRORS ' + JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (markId) {
      await dispatch('unmark', { id: markId }, env).catch(() => {});
    }
    if (task) await finish(task);
    await server.stop();
  }
}