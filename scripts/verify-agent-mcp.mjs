// MCP サーバ（stdio）とページの連動を検証する（ego lite）。
// tools/list が core 定義と一致 / view・find・capture が動く / mark がページとファイルに同期 /
// リロードで復元 / unmark で消える / ユーザー入力で view が更新される。
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mcpToolSpecs } from '../src/core/index.ts';
import { OUT, openSpace, finish, gotoReady, sleep } from './lib/ego-driver.mjs';

const PHASE3 = `${OUT}phase3/`;
const BASE = 'http://localhost:5174';

export async function run(ego, _args, opts = {}) {
  await fs.mkdir(PHASE3, { recursive: true });
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const nodePath = opts.node ?? process.execPath;
  const { task, page } = await openSpace(ego);
  const client = new Client({ name: 'storycanvas-verify', version: '0.0.1' });
  try {
    const ready = async () => {
      await page.waitForFunction('typeof window.__scMountMs === "number"', undefined, { timeout: 120000 });
      await page.waitForFunction('window.__scCanvas && window.__scCanvas.getStats().pending === 0', undefined, { timeout: 60000 });
      await page.waitForFunction('window.__scAgent && typeof window.__scAgent.view === "function"', undefined, { timeout: 60000 });
      await sleep(2500);
    };
    await gotoReady(page, `${BASE}/?mode=gpu&lod=0`, { settle: 0 });
    await ready();

    await client.connect(new StdioClientTransport({ command: nodePath, args: [`${root}/mcp/server.mjs`, '--base', BASE] }));
    const call = (name, args = {}) => client.callTool({ name, arguments: args });

    const out = { at: new Date().toISOString(), viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })) };
    const tools = await client.listTools();
    out.tools = tools.tools.map((t) => t.name);
    const coreSpecs = mcpToolSpecs();
    out.coreTools = coreSpecs.map((t) => t.name);
    out.toolSchemasMatch =
      tools.tools.length === coreSpecs.length &&
      tools.tools.every(
        (t, i) => t.name === coreSpecs[i].name && t.description === coreSpecs[i].description && JSON.stringify(t.inputSchema) === JSON.stringify(coreSpecs[i].parameters),
      );
    console.log('tools', out.tools.join(','));

    const v = await call('view');
    out.view = JSON.parse(v.content[0].text);
    const countEls = (nodes) => nodes.reduce((n, x) => n + 1 + (x.children ? countEls(x.children) : 0), 0);
    out.elementCount = countEls(out.view.view);
    out.viewFreshMs = Date.now() - out.view.updatedAt;
    console.log('view elements', out.elementCount, 'fresh', out.viewFreshMs, 'ms');

    const f = JSON.parse((await call('find', { query: 'button' })).content[0].text);
    out.find = { total: f.total, hits: f.hits.slice(0, 3) };
    console.log('find hits', f.hits.length);

    const cap = await call('capture', { target: 'view', scale: 0.25 });
    const img = cap.content.find((c) => c.type === 'image');
    const meta = JSON.parse(cap.content.find((c) => c.type === 'text').text);
    const png = Buffer.from(img.data, 'base64');
    out.capture = { width: meta.width, height: meta.height, magic: png.subarray(0, 8).toString('hex'), bytes: png.length };
    await fs.writeFile(`${PHASE3}w6-capture.png`, png);
    console.log('capture', JSON.stringify(out.capture));

    const targetId = f.hits[0]?.id;
    const marksBefore = await page.evaluate(() => window.__scMarks.count());
    const fileBefore = JSON.parse(await fs.readFile(`${root}/.marks/marks.json`, 'utf8')).length;
    const markRes = await call('mark', { kind: 'pin', target: targetId, text: 'agent pin' });
    if (markRes.isError) {
      out.markError = markRes.content[0].text;
      console.log('mark error', out.markError);
    } else {
      out.markId = JSON.parse(markRes.content[0].text).id;
    }
    await sleep(600);
    // ページへの mark:add 反映は非同期。件数が増えるまで待つ。
    await page
      .waitForFunction(`window.__scMarks.count() > ${marksBefore}`, undefined, { timeout: 5000 })
      .catch(() => {});
    out.marksAfterAdd = await page.evaluate(() => window.__scMarks.count());
    const saved = JSON.parse(await fs.readFile(`${root}/.marks/marks.json`, 'utf8'));
    out.marksFile = saved.length;
    out.marksDelta = { page: out.marksAfterAdd - marksBefore, file: out.marksFile - fileBefore };
    await page.screenshot({ path: `${PHASE3}w5-mark-pin.png` });
    console.log('mark', out.markId, 'page', out.marksAfterAdd, 'file', out.marksFile, 'delta', JSON.stringify(out.marksDelta));

    // W7: 実ユーザー入力（検索タイプ）で layout が変化 → 3s 以内に view が更新される
    const before = out.view.view.length;
    await page.keyboard.press('/');
    await page.keyboard.type('switch');
    await sleep(3000);
    const v2 = JSON.parse((await call('view')).content[0].text);
    out.freshness = { beforeMs: out.view.updatedAt, afterMs: v2.updatedAt, beforeTop: before, afterTop: v2.view.length };
    console.log('freshness', JSON.stringify(out.freshness));

    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
    await sleep(1500);
    out.marksAfterReload = await page.evaluate(() => window.__scMarks.count());
    await page.screenshot({ path: `${PHASE3}w5-mark-reload.png` });
    console.log('reload marks', out.marksAfterReload);

    const un = JSON.parse((await call('unmark', { id: out.markId })).content[0].text);
    // ページへの mark:remove 反映は非同期。固定待ちではなく件数が減るまで待つ。
    await page
      .waitForFunction(`window.__scMarks.count() < ${out.marksAfterAdd}`, undefined, { timeout: 5000 })
      .catch(() => {});
    out.marksAfterUnmark = await page.evaluate(() => window.__scMarks.count());
    console.log('unmark', un.removed, out.marksAfterUnmark);

    const ex = (await call('export')).content[0].text;
    out.exportText = ex;

    out.ok = {
      toolsMatchCore: out.toolSchemasMatch,
      viewRich: out.elementCount >= 100,
      fresh: out.viewFreshMs < 5000,
      findWorks: f.hits.length > 0,
      capturePng: out.capture.magic.startsWith('89504e47') && out.capture.width > 100,
      marksAdded: out.marksDelta.page === 1 && out.marksDelta.file === 1,
      restored: out.marksAfterReload === out.marksAfterAdd,
      unmarked: out.marksAfterUnmark === out.marksAfterAdd - 1,
      viewUpdated: v2.updatedAt > out.view.updatedAt || v2.view.length !== before,
    };
    await fs.writeFile(`${PHASE3}mcp-run.json`, JSON.stringify(out, null, 2));
    console.log('OK', JSON.stringify(out.ok));
    return { ok: Object.values(out.ok).every(Boolean) };
  } finally {
    try {
      await client.close();
    } catch {
      // 接続前に失敗した場合は何もしない。
    }
    await finish(task);
  }
}
