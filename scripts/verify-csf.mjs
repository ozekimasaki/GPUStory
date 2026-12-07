import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/Users/hypersthene/lab/GPUStory-verify/phase4/';
const BASE = 'http://localhost:5174/';

await fs.mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  userDataDir: OUT + 'chrome-profile-csf',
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

await page.goto(BASE + '?mode=gpu&tags=csf&force=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('typeof window.__scMountMs === "number"', { timeout: 120000, polling: 500 });
await page.waitForFunction('window.__scCanvas.getStats().pending === 0', { timeout: 60000, polling: 500 });
await sleep(2500);

const data = await page.evaluate(() => {
  const layout = window.__scLayout;
  const inst = layout.instances.map((i) => ({
    storyId: i.storyId,
    variantId: i.variantId,
    label: i.label,
    theme: i.theme,
    width: i.width,
    bodyHeight: i.bodyHeight,
    tags: i.tags,
  }));
  return {
    count: inst.length,
    byStory: inst.reduce((acc, i) => ((acc[i.storyId] = (acc[i.storyId] ?? 0) + 1), acc), {}),
    variants: [...new Set(inst.map((i) => `${i.storyId}::${i.variantId}`))],
    labels: [...new Set(inst.map((i) => i.label))],
    heights: [...new Set(inst.map((i) => `${i.storyId}::${i.variantId}=${i.bodyHeight}`))],
    decorators: document.querySelectorAll('[data-storybook-decorator="glass-button"]').length,
    stats: window.__scCanvas.getStats(),
  };
});

await page.screenshot({ path: OUT + 'csf-matrix.png' });

const failures = [];
const need = (cond, msg) => {
  if (!cond) failures.push(msg);
};
need(data.count === 32, `expected 32 instances (8 variants x 2 themes x 2 widths), got ${data.count}`);
need(data.byStory['csf/csf-glass-button'] === 16, `glass-button instances: ${data.byStory['csf/csf-glass-button']}`);
need(data.byStory['csf/csf-status-badge'] === 16, `status-badge instances: ${data.byStory['csf/csf-status-badge']}`);
need(data.labels.some((l) => l.includes('Outline (custom name)')), 'custom story name (name) missing');
need(data.labels.some((l) => l.includes('Destructive (storyName)')), 'CSF2 storyName missing');
need(!data.labels.some((l) => l.includes('sharedArgs')), 'excludeStories failed: sharedArgs expanded');
need(data.decorators === 16, `decorator wrapped nodes: expected 16, got ${data.decorators}`);
need(data.heights.some((h) => h.endsWith('=104')), 'story-level storycanvas.height override (104) missing');
need(errors.length === 0, `console/page errors: ${errors.join(' | ')}`);

const result = { at: new Date().toISOString(), url: BASE + '?mode=gpu&tags=csf&force=1', ...data, errors, badResponses, failures, ok: failures.length === 0 };
await fs.writeFile(OUT + 'csf-verify.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ok: result.ok, count: data.count, byStory: data.byStory, decorators: data.decorators, failures, errors }, null, 2));

await browser.close();
process.exit(result.ok ? 0 : 1);
