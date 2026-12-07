import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const BASE = 'http://localhost:5174/';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile',
  args: ['--window-size=1600,900', '--force-device-scale-factor=1'],
  defaultViewport: { width: 1600, height: 900 },
});
const page = await browser.newPage();
await page.goto(BASE + '?mode=gpu&vrt=100&force=1', { timeout: 60000 });
await page.waitForFunction('window.__scMountMs > 0', { timeout: 180000, polling: 500 });

const runs = [];
for (let i = 0; i < 3; i++) {
  await page.goto(BASE + '?mode=gpu&vrt=100&force=1', { timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 180000, polling: 500 });
  await page.waitForFunction('window.storycanvasVrt', { timeout: 180000, polling: 500 });
  const r = await page.evaluate(() => window.storycanvasVrt);
  runs.push({ totalMs: r.totalMs, baselineMs: r.baselineMs, settleMs: r.settleMs, afterMs: r.afterMs, diffMs: r.diffMs, changed: r.changedCount, samples: r.samples.length });
  console.log('vrt', i + 1, r.totalMs, 'baseline', r.baselineMs, 'after', r.afterMs, 'diff', r.diffMs, 'changed', r.changedCount);
  await sleep(3000);
}
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const result = { runs, medianTotalMs: med(runs.map((r) => r.totalMs)), pass: med(runs.map((r) => r.totalMs)) < 10000 };
console.log('VRT_PARALLEL', JSON.stringify(result));
await fs.writeFile(OUT + 'vrt-parallel.json', JSON.stringify(result, null, 2));
await browser.close();
