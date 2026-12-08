import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mcpToolSpecs } from '../src/core/index.ts';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const PHASE3 = OUT + 'phase3/';
const BASE = 'http://localhost:5174';
await fs.mkdir(PHASE3, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  protocolTimeout: 180000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
async function ready() {
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 120000, polling: 500 });
  await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
  await page.waitForFunction('window.__scAgent && typeof window.__scAgent.view === "function"', { timeout: 60000, polling: 300 });
  await sleep(2500);
}
await page.goto(BASE + '/?mode=gpu&lod=0', { waitUntil: 'domcontentloaded' });
await ready();

const client = new Client({ name: 'storycanvas-verify', version: '0.0.1' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [`${import.meta.dirname}/../mcp/server.mjs`, '--base', BASE] }));

const out = { at: new Date().toISOString() };
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return r;
};

const tools = await client.listTools();
out.tools = tools.tools.map((t) => t.name);
const coreSpecs = mcpToolSpecs();
out.coreTools = coreSpecs.map((t) => t.name);
out.toolSchemasMatch =
  tools.tools.length === coreSpecs.length &&
  tools.tools.every((t, i) => t.name === coreSpecs[i].name && t.description === coreSpecs[i].description && JSON.stringify(t.inputSchema) === JSON.stringify(coreSpecs[i].parameters));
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
await fs.writeFile(PHASE3 + 'w6-capture.png', png);
console.log('capture', JSON.stringify(out.capture));

const targetId = f.hits[0]?.id;
const marksBefore = await page.evaluate(() => window.__scMarks.count());
const fileBefore = JSON.parse(await fs.readFile(`${import.meta.dirname}/../.marks/marks.json`, 'utf8')).length;
const markRes = await call('mark', { kind: 'pin', target: targetId, text: 'agent pin' });
if (markRes.isError) {
  out.markError = markRes.content[0].text;
  console.log('mark error', out.markError);
} else {
  out.markId = JSON.parse(markRes.content[0].text).id;
}
await sleep(600);
out.marksAfterAdd = await page.evaluate(() => window.__scMarks.count());
const saved = JSON.parse(await fs.readFile(`${import.meta.dirname}/../.marks/marks.json`, 'utf8'));
out.marksFile = saved.length;
out.marksDelta = { page: out.marksAfterAdd - marksBefore, file: out.marksFile - fileBefore };
await page.screenshot({ path: PHASE3 + 'w5-mark-pin.png' });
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
await page.screenshot({ path: PHASE3 + 'w5-mark-reload.png' });
console.log('reload marks', out.marksAfterReload);

const un = JSON.parse((await call('unmark', { id: out.markId })).content[0].text);
await sleep(500);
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
await fs.writeFile(PHASE3 + 'mcp-run.json', JSON.stringify(out, null, 2));
console.log('OK', JSON.stringify(out.ok));
await client.close();
await browser.close();
process.exit(Object.values(out.ok).every(Boolean) ? 0 : 1);
