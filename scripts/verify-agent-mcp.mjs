// MCP サーバ（stdio）とページの連動を検証する（ego lite）。
// tools/list が contract/tools.json と一致 / view・find・capture が動く / mark がページとファイルに同期 /
// リロードで復元 / unmark で消える / ユーザー入力で view が更新される。
// 待機は固定 sleep ではなく waitFor / page.waitForFunction の条件待ち。
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { BASE as APP_BASE, OUT, openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { callTool, waitFor } from './lib/e2e-kit.mjs';

const PHASE3 = `${OUT}phase3/`;
const BASE = APP_BASE.replace(/\/$/, '');

export async function run(ego, _args, opts = {}) {
  await fs.mkdir(PHASE3, { recursive: true });
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const nodePath = opts.node ?? process.execPath;
  const contract = JSON.parse(readFileSync(path.join(root, 'contract', 'tools.json'), 'utf8'));
  const { task, page } = await openSpace(ego);
  const client = new Client({ name: 'storycanvas-verify', version: '0.0.1' });
  let markId;
  try {
    const ready = async () => {
      await page.waitForFunction('typeof window.__scMountMs === "number"', undefined, { timeout: 120000 });
      await page.waitForFunction('window.__scCanvas && window.__scCanvas.getStats().pending === 0', undefined, { timeout: 60000 });
      await page.waitForFunction('window.__scAgent && typeof window.__scAgent.view === "function"', undefined, { timeout: 60000 });
      await waitFor(async () => (await page.evaluate(() => window.__scAgent?.view()?.updatedAt ?? 0)) > 0, { label: 'agent view の公開' });
    };
    await gotoReady(page, `${BASE}/?mode=gpu&lod=0`, { settle: 0 });
    await ready();

    await client.connect(new StdioClientTransport({ command: nodePath, args: [`${root}/mcp/server.mjs`, '--base', BASE] }));
    const call = (name, args = {}) => callTool(client, name, args);

    const out = { at: new Date().toISOString(), viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })) };
    const tools = await client.listTools();
    out.tools = tools.tools.map((t) => t.name);
    out.contractTools = contract.tools.map((t) => t.name);
    out.toolSchemasMatch =
      tools.tools.length === contract.toolCount &&
      tools.tools.every(
        (t, i) =>
          t.name === contract.tools[i].name &&
          t.description === contract.tools[i].description &&
          JSON.stringify(t.inputSchema) === JSON.stringify(contract.tools[i].parameters),
      );
    console.log('tools', out.tools.join(','));

    const v = await call('view');
    out.view = v.json;
    const countEls = (nodes) => (nodes ?? []).reduce((n, x) => n + 1 + (x.children ? countEls(x.children) : 0), 0);
    out.elementCount = countEls(out.view.view);
    out.viewFreshMs = Date.now() - out.view.updatedAt;
    console.log('view elements', out.elementCount, 'fresh', out.viewFreshMs, 'ms');

    const f = await call('find', { query: 'button' });
    out.find = { total: f.json?.total, hits: f.json?.hits?.slice(0, 3) };
    console.log('find hits', f.json?.hits?.length);

    const cap = await call('capture', { target: 'view', scale: 0.25 });
    const png = Buffer.from(cap.image?.data ?? '', 'base64');
    out.capture = { width: cap.json?.width, height: cap.json?.height, magic: png.subarray(0, 8).toString('hex'), bytes: png.length };
    await fs.writeFile(`${PHASE3}w6-capture.png`, png);
    console.log('capture', JSON.stringify(out.capture));

    const targetId = f.json?.hits?.[0]?.id;
    const marksBefore = await page.evaluate(() => window.__scMarks.count());
    const marksFile = `${root}/.marks/marks.json`;
    const fileBefore = await fs.readFile(marksFile, 'utf8').then((t) => JSON.parse(t).length).catch(() => 0);
    const markText = 'agent pin: 長いレビュー注釈でもピンの外にはみ出さない';
    const markRes = await call('mark', { kind: 'pin', target: targetId, text: markText });
    if (markRes.isError) {
      out.markError = markRes.text;
      console.log('mark error', out.markError);
    } else {
      out.markId = markRes.json?.id;
      markId = out.markId;
    }
    // ページへの mark:add 反映とファイル保存は非同期。件数が増えるまで待つ。
    await page.waitForFunction(`window.__scMarks.count() > ${marksBefore}`, undefined, { timeout: 5000 }).catch(() => {});
    await waitFor(
      async () => JSON.parse(await fs.readFile(marksFile, 'utf8')).length === fileBefore + 1,
      { timeout: 5000, label: 'marks.json の更新' },
    ).catch(() => {});
    out.marksAfterAdd = await page.evaluate(() => window.__scMarks.count());
    const saved = JSON.parse(await fs.readFile(marksFile, 'utf8'));
    out.marksFile = saved.length;
    out.marksDelta = { page: out.marksAfterAdd - marksBefore, file: out.marksFile - fileBefore };
    out.pinBounds = await page.evaluate((text) => {
      const pin = [...document.querySelectorAll('[title]')].find(node => node.title === text);
      return {
        present: !!pin,
        width: pin?.clientWidth,
        height: pin?.clientHeight,
        scrollWidth: pin?.scrollWidth,
        scrollHeight: pin?.scrollHeight,
        fits: !!pin && pin.scrollWidth <= pin.clientWidth && pin.scrollHeight <= pin.clientHeight,
      };
    }, markText);
    await page.screenshot({ path: `${PHASE3}w5-mark-pin.png` });
    console.log('mark', out.markId, 'page', out.marksAfterAdd, 'file', out.marksFile, 'delta', JSON.stringify(out.marksDelta));

    const before = out.view.view.length;
    await page.click('[data-testid="toolbar-search"]');
    await page.keyboard.type('switch');
    const v2 = await waitFor(
      async () => {
        const r = await call('view');
        const fresh = r.json?.updatedAt > out.view.updatedAt || r.json?.view?.length !== before;
        return fresh ? r.json : null;
      },
      { timeout: 8000, label: 'ユーザー入力後の view 更新' },
    );
    out.freshness = { beforeMs: out.view.updatedAt, afterMs: v2.updatedAt, beforeTop: before, afterTop: v2.view.length };
    console.log('freshness', JSON.stringify(out.freshness));

    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
    await page.waitForFunction(`window.__scMarks.count() >= ${out.marksAfterAdd}`, undefined, { timeout: 8000 }).catch(() => {});
    out.marksAfterReload = await page.evaluate(() => window.__scMarks.count());
    await page.screenshot({ path: `${PHASE3}w5-mark-reload.png` });
    console.log('reload marks', out.marksAfterReload);

    const un = await call('unmark', { id: out.markId });
    if (!un.isError && un.json?.removed) markId = undefined;
    // ページへの mark:remove 反映は非同期。固定待ちではなく件数が減るまで待つ。
    await page
      .waitForFunction(`window.__scMarks.count() < ${out.marksAfterAdd}`, undefined, { timeout: 5000 })
      .catch(() => {});
    out.marksAfterUnmark = await page.evaluate(() => window.__scMarks.count());
    console.log('unmark', un.json?.removed, out.marksAfterUnmark);

    const ex = await call('export');
    out.exportText = ex.text;

    out.ok = {
      toolsMatchContract: out.toolSchemasMatch,
      viewRich: out.elementCount >= 100,
      fresh: out.viewFreshMs < 5000,
      findWorks: (f.json?.hits?.length ?? 0) > 0,
      capturePng: out.capture.magic.startsWith('89504e47') && out.capture.width > 100,
      marksAdded: out.marksDelta.page === 1 && out.marksDelta.file === 1,
      pinFits: out.pinBounds.fits,
      restored: out.marksAfterReload === out.marksAfterAdd,
      unmarked: out.marksAfterUnmark === out.marksAfterAdd - 1,
      viewUpdated: v2.updatedAt > out.view.updatedAt || v2.view.length !== before,
    };
    await fs.writeFile(`${PHASE3}mcp-run.json`, JSON.stringify(out, null, 2));
    console.log('OK', JSON.stringify(out.ok));
    return { ok: Object.values(out.ok).every(Boolean) };
  } finally {
    try {
      if (markId) {
        const removed = await callTool(client, 'unmark', { id: markId });
        if (removed.isError) throw new Error(`mark cleanup: ${removed.text}`);
      }
    } finally {
      try {
        await client.close();
      } finally {
        await finish(task);
      }
    }
  }
}
