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
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));

async function collect(url, key, timeout = 240000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(`window.${key}`, { timeout, polling: 500 });
  return page.evaluate(`window.${key}`);
}

const results = {};

results.bench1000stress = await collect(BASE + '?mode=gpu&n=1000&tags=stress&bench=1', 'storycanvasBench');
console.log('stress1000', results.bench1000stress.avgFps, results.bench1000stress.p95Ms, results.bench1000stress.mountMs, results.bench1000stress.settleMs);

results.bench3000stress = await collect(BASE + '?mode=gpu&n=3000&tags=stress&bench=1', 'storycanvasBench');
console.log('stress3000', results.bench3000stress.avgFps, results.bench3000stress.p95Ms, results.bench3000stress.mountMs, results.bench3000stress.settleMs);
await page.screenshot({ path: OUT + 'kpi-3000-stress.png' });

results.vrt100 = await collect(BASE + '?mode=gpu&vrt=100', 'storycanvasVrt');
console.log('vrt100', results.vrt100.totalMs, results.vrt100.changedCount, results.vrt100.mode);
await page.screenshot({ path: OUT + 'kpi-vrt-panel.png' });

results.benchDom300 = await collect(BASE + '?mode=dom&n=300&bench=1', 'storycanvasBench');
console.log('dom300', results.benchDom300.avgFps, results.benchDom300.p95Ms, results.benchDom300.nodes);

results.vrtDom20 = await collect(BASE + '?mode=dom&vrt=20', 'storycanvasVrt');
console.log('vrtDom20', results.vrtDom20.totalMs, results.vrtDom20.mode);

await page.goto(BASE + '?mode=gpu', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 120000, polling: 500 });
await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
const bootBefore = await page.evaluate(() => window.__scBootId);
const storyPath = new URL('../src/stories/glisse/button.story.tsx', import.meta.url).pathname;
const original = await fs.readFile(storyPath, 'utf8');
const t0 = Date.now();
await fs.writeFile(storyPath, original.replace("label: 'Glass'", "label: 'GlassHmr'"));
await page.waitForFunction(
  () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · GlassHmr · light · 375'),
  { timeout: 30000, polling: 100 },
);
const hmrMs = Date.now() - t0;
const hmr = await page.evaluate(() => ({ bootId: window.__scBootId, log: window.__scHmrLog, nodes: window.__scCanvas.getStats().nodes }));
await fs.writeFile(storyPath, original);
await page.waitForFunction(
  () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · Glass · light · 375'),
  { timeout: 30000, polling: 100 },
);
results.hmr = { bootBefore, bootAfter: hmr.bootId, sameBoot: bootBefore === hmr.bootId, hmrMs, nodes: hmr.nodes, log: hmr.log.slice(-8) };
console.log('hmr', results.hmr.sameBoot, results.hmr.hmrMs, results.hmr.nodes);

results.mixed1000 = { responsive: false };
try {
  await page.goto(BASE + '?mode=gpu&n=1000', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 90000, polling: 500 });
  await new Promise((r) => setTimeout(r, 5000));
  const s1 = await page.evaluate(() => window.__scCanvas.getStats());
  await new Promise((r) => setTimeout(r, 3000));
  const s2 = await page.evaluate(() => window.__scCanvas.getStats());
  results.mixed1000 = { responsive: true, nodes: s2.nodes, pending: s2.pending, framesDelta: s2.frames - s1.frames };
} catch (e) {
  results.mixed1000 = { responsive: false, error: String(e).slice(0, 160) };
}
console.log('mixed1000', JSON.stringify(results.mixed1000));

try {
  await page.goto(BASE + '?mode=gpu', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('window.__scCanvas && window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
  await new Promise((r) => setTimeout(r, 4000));
  results.idle = await page.evaluate(() => ({
    stats: window.__scCanvas.getStats(),
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
  }));
  await page.screenshot({ path: OUT + 'kpi-idle-default.png' });
  console.log('idle', JSON.stringify(results.idle.stats));
} catch (e) {
  results.idle = { error: String(e).slice(0, 160) };
}

await fs.writeFile(OUT + 'kpi2.json', JSON.stringify(results, null, 2));
await browser.close();
console.log('KPI2_DONE');