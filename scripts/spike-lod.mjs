import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const BASE = 'http://localhost:5174/';
const KEYS = ['glisse/switch/on/light/375', 'glisse/button/filled/light/375', 'glisse/glass/regular/light/768'];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  protocolTimeout: 240000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
const cdp = await page.createCDPSession();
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
  const taskPct = Math.round(((m1.TaskDuration - m0.TaskDuration) / seconds) * 1000) / 10;
  const lod = await page.evaluate(() => window.__scLod);
  return { taskPct, lod };
}

async function snapUrl(key) {
  return page.evaluate(async (k) => {
    const c = window.__scCanvas;
    const inst = window.__scLayout.instances.find((i) => i.key === k);
    const el = c.getNodes().find((e) => {
      const r = c.getNodeRect(e);
      return r && Math.abs(r.x - inst.rect.x) < 1 && Math.abs(r.y - inst.rect.y) < 1;
    });
    const img = await c.snapshot(el, { scale: 1 });
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext('2d').putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  }, key);
}

async function diffPct(a, b) {
  return page.evaluate(
    async ({ a, b }) => {
      const load = async (u) => {
        const im = new Image();
        im.src = u;
        await im.decode();
        const cv = document.createElement('canvas');
        cv.width = im.width;
        cv.height = im.height;
        const cx = cv.getContext('2d');
        cx.drawImage(im, 0, 0);
        return cx.getImageData(0, 0, cv.width, cv.height);
      };
      const A = await load(a);
      const B = await load(b);
      const d = window.__scDiff(A, B, { threshold: 8 });
      return Math.round((d.changed / d.total) * 1000) / 10;
    },
    { a, b },
  );
}

const results = { variants: {} };

await gotoReady(BASE + '?mode=gpu&force=1&refract=on');
const baseline = {};
for (const k of KEYS) baseline[k] = await snapUrl(k);
console.log('baseline captured');

for (const [name, url] of [
  ['a_refract_only', BASE + '?mode=gpu&lod=0&refract=off'],
  ['b_lod_only', BASE + '?mode=gpu&lod=1&refract=on'],
  ['c_both', BASE + '?mode=gpu&lod=1&refract=auto'],
]) {
  await gotoReady(url);
  const idle = await idleCpu(10);
  const fidelity = {};
  for (const k of KEYS) fidelity[k] = await diffPct(baseline[k], await snapUrl(k));
  const maxPct = Math.max(...Object.values(fidelity));
  results.variants[name] = { ...idle, fidelity, maxFidelityPct: maxPct };
  console.log(name, JSON.stringify({ taskPct: idle.taskPct, lod: idle.lod, maxPct }));
  if (name === 'c_both') await page.screenshot({ path: OUT + 'spike-lod-overview.png' });
}

results.mixed1000 = { responsive: false };
try {
  await gotoReady(BASE + '?mode=gpu&n=1000&lod=1&refract=auto', 90000);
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

const g = (v, lodOn) =>
  v.taskPct <= 40 && v.maxFidelityPct <= 5 && (!lodOn || results.mixed1000.responsive) &&
  results.bench1000.avgFps >= 100 && results.bench1000.p95Ms <= 12 && results.vrt100.totalMs < 10000;
results.verdict = g(results.variants.c_both, true)
  ? 'c_both'
  : g(results.variants.b_lod_only, true)
    ? 'b_lod_only'
    : results.variants.a_refract_only.taskPct <= 40 && results.variants.a_refract_only.maxFidelityPct <= 5
      ? 'a_refract_only'
      : 'degraded';
console.log('VERDICT', results.verdict);

await fs.writeFile(OUT + 'spike-phase2.json', JSON.stringify(results, null, 2));
await browser.close();
console.log('SPIKE_DONE');