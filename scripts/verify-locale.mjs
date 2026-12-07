import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/phase5/';
const BASE = 'http://localhost:5174/';

await fs.mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile-locale',
  protocolTimeout: 120000,
  args: ['--window-size=1600,900', '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => {
  if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
});

async function ready(url) {
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 120000, polling: 500 });
  await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
  await sleep(2000);
}

const snap = () =>
  page.evaluate(() => {
    const inst = window.__scLayout.instances;
    return {
      count: inst.length,
      locales: inst.reduce((acc, i) => ((acc[i.locale] = (acc[i.locale] ?? 0) + 1), acc), {}),
      keys: inst.slice(0, 4).map((i) => i.key),
      labels: inst.map((i) => i.label),
      rows: [...new Set(inst.map((i) => `${i.theme}/${i.width}/${i.locale}`))],
      texts: [...document.querySelectorAll('.sc-frame-content')].map((el) => el.textContent ?? ''),
      stats: window.__scCanvas.getStats(),
    };
  });

await ready('?mode=gpu&tags=locale&force=1');
const loc = await snap();
await page.screenshot({ path: OUT + 'locale-matrix.png' });

await ready('?mode=gpu&q=button&force=1');
const btn = await snap();

const failures = [];
const need = (cond, msg) => {
  if (!cond) failures.push(msg);
};
need(loc.count === 16, `locale stories: expected 16 (native 1x2x2x2 + CSF 1x2x2x2), got ${loc.count}`);
need(loc.locales.ja === 8 && loc.locales.en === 8, `locale split: ${JSON.stringify(loc.locales)}`);
need(loc.keys.every((k) => k.endsWith('/ja') || k.endsWith('/en')), `keys must end with locale: ${loc.keys[0]}`);
need(loc.labels.some((l) => l.endsWith(' · ja')) && loc.labels.some((l) => l.endsWith(' · en')), 'labels missing locale suffix');
need(loc.rows.length === 8, `distinct rows: expected 8, got ${loc.rows.length}`);
need(loc.texts.some((t) => t.includes('保存')) && loc.texts.some((t) => t.includes('Save')), 'ja/en copy not rendered (native)');
need(loc.texts.some((t) => t.includes('キャンセル')) && loc.texts.some((t) => t.includes('Cancel')), 'ja/en cancel copy not rendered');
need(loc.texts.some((t) => t.includes('こんにちは')) && loc.texts.some((t) => t.includes('Hello')), 'CSF globals.locale copy not rendered');
// animated variant (loading) は既定で除外されるため glisse button 7 variants * 4 + CSF glass button 16 = 44
need(btn.count === 44, `button search instances: expected 44 (native 28 + CSF 16), got ${btn.count}`);
need(btn.labels.every((l) => l.endsWith(' · ja')), 'non-opted stories must stay single-locale ja');
need(errors.length === 0, `console/page errors: ${errors.join(' | ')}`);
need(badResponses.length === 0, `bad responses: ${badResponses.join(' | ')}`);

const result = {
  at: new Date().toISOString(),
  localeStory: { count: loc.count, locales: loc.locales, rows: loc.rows, keys: loc.keys },
  buttonFilter: { count: btn.count, allJa: btn.labels.every((l) => l.endsWith(' · ja')) },
  errors,
  badResponses,
  failures,
  ok: failures.length === 0,
};
await fs.writeFile(OUT + 'locale-verify.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

await browser.close();
process.exit(result.ok ? 0 : 1);
