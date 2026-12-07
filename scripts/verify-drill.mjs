import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const PHASE3 = OUT + 'phase3/';
const BASE = 'http://localhost:5174/';
await fs.mkdir(PHASE3, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  protocolTimeout: 120000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });

const key = 'glisse/switch/on/light/375';
await page.goto(BASE + '?mode=gpu&lod=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 120000, polling: 500 });
await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
await page.evaluate((k) => {
  const c = window.__scCanvas;
  const inst = window.__scLayout.instances.find((x) => x.key === k);
  const vw = c.surface.clientWidth;
  const vh = c.surface.clientHeight;
  c.setCamera({ x: inst.rect.x + inst.rect.width / 2 - vw / 2, y: inst.rect.y + inst.rect.height / 2 - vh / 2, zoom: 1 });
}, key);
await sleep(800);

const probe = await page.evaluate((k) => {
  const c = window.__scCanvas;
  const inst = window.__scLayout.instances.find((x) => x.key === k);
  const cam = c.getCamera();
  const frames = [...document.querySelectorAll('.sc-frame')];
  let best = null;
  let bestD = Infinity;
  for (const f of frames) {
    const r = c.getElementRect(f);
    if (!r) continue;
    const d = Math.abs(r.x + r.width / 2 - (inst.rect.x + inst.rect.width / 2)) + Math.abs(r.y + r.height / 2 - (inst.rect.y + inst.rect.height / 2));
    if (d < bestD) {
      best = f;
      bestD = d;
    }
  }
  if (!best) return { error: 'no frame' };
  const el = best.querySelector('[aria-label], [role="switch"], button, input');
  const target = el ?? best;
  const r = c.getElementRect(target);
  const sr = c.surface.getBoundingClientRect();
  return {
    label: target.getAttribute?.('aria-label') ?? target.tagName,
    role: target.getAttribute?.('role') ?? null,
    sx: sr.left + (r.x + r.width / 2 - cam.x) * cam.zoom,
    sy: sr.top + (r.y + r.height / 2 - cam.y) * cam.zoom,
  };
}, key);
console.log('probe', JSON.stringify(probe));
if (probe.error) process.exit(1);

await page.evaluate(() => {
  window.__probe = { winClick: 0, winDbl: 0, docCapClick: 0, elClick: 0, elDbl: 0 };
  window.addEventListener('click', () => window.__probe.winClick++, true);
  window.addEventListener('dblclick', () => window.__probe.winDbl++, true);
  document.addEventListener('click', () => window.__probe.docCapClick++, true);
  const el = document.querySelector('[role="switch"]');
  el?.addEventListener('click', () => window.__probe.elClick++);
  el?.addEventListener('dblclick', () => window.__probe.elDbl++);
});
await page.mouse.click(probe.sx, probe.sy, { clickCount: 2 });
await sleep(500);
let afterDbl = await page.evaluate(() => window.__scInspector);
const probe1 = await page.evaluate(() => window.__probe);
if (afterDbl.depth === 0) {
  await page.mouse.click(probe.sx, probe.sy);
  await sleep(120);
  await page.mouse.click(probe.sx, probe.sy);
  await sleep(500);
  afterDbl = await page.evaluate(() => window.__scInspector);
}
const probe2 = await page.evaluate(() => window.__probe);
console.log('probe-events', JSON.stringify({ probe1, probe2 }));
await page.screenshot({ path: PHASE3 + 'w1-drill.png' });
await page.keyboard.press('Escape');
await sleep(300);
const afterEsc = await page.evaluate(() => window.__scInspector);
console.log('dbl', JSON.stringify(afterDbl), 'esc', JSON.stringify(afterEsc));

const ok = {
  depthUp: afterDbl.depth >= 2,
  labelled: (afterDbl.drill ?? []).length >= 1,
  escPops: (afterEsc.drill ?? []).length === (afterDbl.drill ?? []).length - 1,
};
await fs.writeFile(PHASE3 + 'drill.json', JSON.stringify({ probe, afterDbl, afterEsc, ok }, null, 2));
console.log('OK', JSON.stringify(ok));
await browser.close();
process.exit(ok.depthUp && ok.labelled && ok.escPops ? 0 : 1);
