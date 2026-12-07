import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const PHASE3 = OUT + 'phase3/';
const BASE = 'http://localhost:5174/';

await fs.mkdir(PHASE3, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  protocolTimeout: 240000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });

async function gotoReady(url, timeout = 120000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout, polling: 500 });
  await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
  await sleep(2000);
}

async function idleCpu(ms = 10000) {
  const t0 = await page.metrics();
  const wall0 = Date.now();
  await sleep(ms);
  const t1 = await page.metrics();
  const wall = (Date.now() - wall0) / 1000;
  return {
    pct: Math.round(((t1.TaskDuration - t0.TaskDuration) / wall) * 1000) / 10,
    wall,
    scriptMs: Math.round((t1.ScriptDuration - t0.ScriptDuration) * 1000),
  };
}

const out = { at: new Date().toISOString(), kind: 'synthetic', idle: [], lod: null, notes: [] };

// snapshot モードは既知の capture ストーム（README/spike-phase2.json）のため、
// 既定の合成プレースホルダを計測対象にする。
for (let i = 0; i < 3; i++) {
  await gotoReady(BASE + '?mode=gpu&lod=1');
  await page.evaluate(() => {
    const w = window;
    w.__scLod = w.__scLod ?? {};
  });
  const l0 = await page.evaluate(() => ({ lod: window.__scLod, debug: window.__scLodDebug, nodes: window.__scLayout.instances.length }));
  await page.screenshot({ path: `${PHASE3}w2-synthetic-overview-${i + 1}.png` });
  const cpu = await idleCpu(10000);
  const l1 = await page.evaluate(() => ({ lod: window.__scLod, debug: window.__scLodDebug, errors: window.__scLodErrors ?? [] }));
  out.idle.push({ run: i + 1, ...cpu, lod: l1.lod, debug: l1.debug });
  out.lod = { nodes: l0.nodes, ...l1.lod, debug: l1.debug };
  console.log('run', i + 1, 'cpu%', cpu.pct, 'lod', JSON.stringify(l1.lod), 'debug', JSON.stringify(l1.debug));
  await sleep(1500);
}

// all-live 基準の overview スクリーンショット（synthetic との目視比較用）
await gotoReady(BASE + '?mode=gpu&lod=0');
await page.screenshot({ path: `${PHASE3}w2-alllive-overview.png` });

out.idleMedianPct = median(out.idle.map((r) => r.pct));
out.verdict = {
  capturingDrained: (out.lod?.capturing ?? -1) === 0,
  placeholderActive: (out.lod?.placeholder ?? 0) > 0,
  cpuUnder40: out.idleMedianPct <= 40,
};
await fs.writeFile(PHASE3 + 'spike-lod2.json', JSON.stringify(out, null, 2));
console.log('MEDIAN', out.idleMedianPct, 'VERDICT', JSON.stringify(out.verdict));
await browser.close();
