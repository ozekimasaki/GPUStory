import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const BASE = 'http://localhost:5174/';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  protocolTimeout: 240000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gotoReady(url, mountTimeout = 90000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: mountTimeout, polling: 500 });
  await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
}

async function idleCpu(seconds = 10) {
  const m0 = await page.metrics();
  await sleep(seconds * 1000);
  const m1 = await page.metrics();
  return {
    taskPct: Math.round(((m1.TaskDuration - m0.TaskDuration) / seconds) * 1000) / 10,
    lod: await page.evaluate(() => window.__scLod),
    heapMB: await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null)),
  };
}

const results = {};

await gotoReady(BASE + '?mode=gpu');
results.idle264 = await idleCpu(10);
console.log('idle264', JSON.stringify(results.idle264));
await page.screenshot({ path: OUT + 'phase2-idle-overview.png' });

results.mixed1000 = { responsive: false };
try {
  await gotoReady(BASE + '?mode=gpu&n=1000', 90000);
  const f0 = await page.evaluate(() => window.__scCanvas.getStats().frames);
  await sleep(3000);
  const f1 = await page.evaluate(() => window.__scCanvas.getStats().frames);
  results.mixed1000 = { responsive: true, framesDelta: f1 - f0, lod: await page.evaluate(() => window.__scLod) };
} catch (e) {
  results.mixed1000 = { responsive: false, error: String(e).slice(0, 140) };
}
console.log('mixed1000', JSON.stringify(results.mixed1000));

await gotoReady(BASE + '?mode=gpu&n=1000&tags=stress&bench=1&force=1', 120000);
await page.waitForFunction('window.storycanvasBench', { timeout: 180000, polling: 500 });
results.bench1000 = await page.evaluate(() => window.storycanvasBench);
console.log('bench1000', results.bench1000.avgFps, results.bench1000.p95Ms);

await gotoReady(BASE + '?mode=gpu&vrt=100&force=1', 120000);
await page.waitForFunction('window.storycanvasVrt', { timeout: 120000, polling: 500 });
results.vrt100 = await page.evaluate(() => window.storycanvasVrt);
console.log('vrt100', results.vrt100.totalMs, results.vrt100.changedCount);
await page.screenshot({ path: OUT + 'phase2-vrt-panel.png' });

await gotoReady(BASE + '?mode=dom&n=300&bench=1', 120000);
await page.waitForFunction('window.storycanvasBench', { timeout: 180000, polling: 500 });
results.benchDom300 = await page.evaluate(() => window.storycanvasBench);
console.log('dom300', results.benchDom300.avgFps, results.benchDom300.p95Ms);

// filmstrip memory via test hook (real pointer input so glisse handlers fire)
await gotoReady(BASE + '?mode=gpu&force=1');
const heapBefore = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
await page.evaluate(() => window.__scFilmstrip.start('glisse/switch/on/light/375'));
await sleep(1000);
const pt = await page.evaluate(() => {
  const c = window.__scCanvas;
  const inst = window.__scLayout.instances.find((x) => x.key === 'glisse/switch/on/light/375');
  const el = c.getNodes().find((e) => {
    const r = c.getNodeRect(e);
    return r && Math.abs(r.x - inst.rect.x) < 1 && Math.abs(r.y - inst.rect.y) < 1;
  });
  const btn = el.querySelector('button');
  const r = c.getElementRect(btn);
  const p = c.worldToScreen({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const sr = c.surface.getBoundingClientRect();
  return { x: p.x + sr.left, y: p.y + sr.top };
});
for (let i = 0; i < 6; i++) {
  await page.mouse.click(pt.x, pt.y);
  await sleep(700);
}
const frames = await page.evaluate(() => window.__scFilmstrip.frames());
const heapDuring = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
await page.evaluate(() => window.__scFilmstrip.stop());
await sleep(1500);
const heapAfter = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
results.filmstrip = { frames, heapBefore, heapDuring, heapAfter };
console.log('filmstrip', JSON.stringify(results.filmstrip));

// HMR + placeholder refresh
await gotoReady(BASE + '?mode=gpu');
await sleep(2500);
const bootBefore = await page.evaluate(() => window.__scBootId);
const storyPath = new URL('../src/stories/glisse/button.story.tsx', import.meta.url).pathname;
const original = await fs.readFile(storyPath, 'utf8');
await fs.writeFile(storyPath, original.replace("label: 'Glass'", "label: 'GlassP2'"));
await page.waitForFunction(
  () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · GlassP2 · light · 375'),
  { timeout: 30000, polling: 100 },
);
await sleep(2500);
results.hmr = {
  sameBoot: bootBefore === (await page.evaluate(() => window.__scBootId)),
  lod: await page.evaluate(() => window.__scLod),
};
await fs.writeFile(storyPath, original);
await page.waitForFunction(
  () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · Glass · light · 375'),
  { timeout: 30000, polling: 100 },
);
console.log('hmr', JSON.stringify(results.hmr));

// baseline HTTP roundtrip (server-side storage)
const meta = {
  id: 'verify-roundtrip__t1',
  key: 'glisse/button/glass/light/375',
  storyId: 'glisse/button',
  variantId: 'glass',
  label: 't1',
  theme: 'light',
  width: 375,
  mutation: 0,
  scale: 1,
  pxWidth: 4,
  pxHeight: 4,
  createdAt: new Date().toISOString(),
};
const pngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC';
const post = await fetch(BASE + '__storycanvas/baselines/', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ meta, pngBase64 }),
});
const list = await (await fetch(BASE + '__storycanvas/baselines/')).json();
const get = await fetch(BASE + '__storycanvas/baselines/verify-roundtrip__t1');
const del = await fetch(BASE + '__storycanvas/baselines/verify-roundtrip__t1', { method: 'DELETE' });
const list2 = await (await fetch(BASE + '__storycanvas/baselines/')).json();
results.baselineHttp = {
  post: post.status,
  listed: list.baselines.some((b) => b.id === meta.id),
  get: get.status,
  getType: get.headers.get('content-type'),
  del: del.status,
  removed: !list2.baselines.some((b) => b.id === meta.id),
};
console.log('baselineHttp', JSON.stringify(results.baselineHttp));

await fs.writeFile(OUT + 'phase2.json', JSON.stringify(results, null, 2));
await browser.close();
console.log('PHASE2_DONE');