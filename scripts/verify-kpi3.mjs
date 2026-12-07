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
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function gotoReady(url, timeout = 120000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout, polling: 500 });
  await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
  await sleep(3000);
}

const results = { vrt: [], dom: [] };

for (let i = 0; i < 3; i++) {
  await gotoReady(BASE + '?mode=gpu&vrt=100&force=1');
  await page.waitForFunction('window.storycanvasVrt', { timeout: 120000, polling: 500 });
  const r = await page.evaluate(() => window.storycanvasVrt);
  results.vrt.push({ totalMs: r.totalMs, baselineMs: r.baselineMs, settleMs: r.settleMs, afterMs: r.afterMs, diffMs: r.diffMs, changed: r.changedCount });
  console.log('vrt', i + 1, r.totalMs);
  await sleep(4000);
}

for (let i = 0; i < 3; i++) {
  await gotoReady(BASE + '?mode=dom&n=300&bench=1');
  await page.waitForFunction('window.storycanvasBench', { timeout: 180000, polling: 500 });
  const r = await page.evaluate(() => window.storycanvasBench);
  results.dom.push({ avgFps: r.avgFps, p95Ms: r.p95Ms, jank: r.jankPercent });
  console.log('dom', i + 1, r.avgFps, r.p95Ms);
  await sleep(4000);
}

// filmstrip replicated with real clicks at fixed viewport
await gotoReady(BASE + '?mode=gpu&force=1');
await page.evaluate(() => {
  const c = window.__scCanvas;
  const inst = window.__scLayout.instances.find((x) => x.key === 'glisse/switch/on/light/375');
  const vw = c.surface.clientWidth, vh = c.surface.clientHeight;
  c.setCamera({ x: inst.rect.x + inst.rect.width / 2 - vw / 2, y: inst.rect.y + inst.rect.height / 2 - vh / 2, zoom: 1 });
});
await sleep(800);
await page.evaluate(() => window.__scFilmstrip.start('glisse/switch/on/light/375'));
await sleep(1200);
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
const heapBefore = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
for (let i = 0; i < 6; i++) {
  await page.mouse.click(pt.x, pt.y);
  await sleep(800);
}
const frames = await page.evaluate(() => window.__scFilmstrip.frames());
const heapDuring = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
await page.evaluate(() => window.__scFilmstrip.stop());
await sleep(1500);
const heapAfter = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
results.filmstrip = { frames, heapBefore, heapDuring, heapAfter };
console.log('filmstrip', JSON.stringify(results.filmstrip));

results.medians = { vrtTotalMs: median(results.vrt.map((v) => v.totalMs)), domAvgFps: median(results.dom.map((d) => d.avgFps)) };
results.gates = {
  vrt10s: results.medians.vrtTotalMs < 10000,
  dom60fps: results.medians.domAvgFps >= 60,
  filmstripFrames: frames >= 2,
  filmstripHeapDelta: heapDuring - heapBefore < 20,
};
console.log('GATES', JSON.stringify(results.gates));
await fs.writeFile(OUT + 'kpi3.json', JSON.stringify(results, null, 2));
await browser.close();
console.log('KPI3_DONE');