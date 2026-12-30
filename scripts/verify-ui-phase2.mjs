import fs from 'node:fs/promises';
import {
  BASE, OUT, openSpace, finish, gotoReady, nodePoint, cellElementPoint,
  installDiagnostics, createDiagnostics, collectDiagnostics,
} from './lib/ego-driver.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { verifyFetch } from './lib/verify-server.mjs';

export async function run(ego) {
  const { task, page } = await openSpace(ego);
  const diagnostics = createDiagnostics();
  const checks = [];
  const label = `verify-ui-${Date.now()}-${process.pid}`;
  const baselines = async () => {
    const response = await verifyFetch(`${BASE}__storycanvas/baselines/`);
    if (!response.ok) throw new Error(`baseline list: ${response.status}`);
    return (await response.json()).baselines.filter((baseline) => baseline.label === label);
  };
  const openPlugin = async (id) => {
    await page.click('[data-testid="toolbar-more"]');
    await page.click(`[data-testid="toolbar-plugin-${id}"]`);
    await page.click('[data-testid="toolbar-more"]');
  };
  const center = async (key) => page.evaluate((k) => {
    const canvas = window.__scCanvas;
    const instance = window.__scLayout.instances.find((item) => item.key === k);
    if (!instance) throw new Error(`missing instance: ${k}`);
    canvas.setCamera({
      x: instance.rect.x + instance.rect.width / 2 - canvas.surface.clientWidth / 2,
      y: instance.rect.y + instance.rect.height / 2 - canvas.surface.clientHeight / 2,
      zoom: 1,
    });
  }, key);
  const need = (name, ok, evidence) => {
    checks.push({ name, ok: !!ok, evidence });
    console.log(JSON.stringify(checks.at(-1)));
  };
  try {
    await fs.mkdir(OUT, { recursive: true });
    await installDiagnostics(page);
    await gotoReady(page, `${BASE}?mode=dom&nav=0`);
    const entryId = await page.evaluate(() => window.__scIndex.find((entry) =>
      entry.storyId === 'glisse/switch' && entry.variantId === 'on')?.id);
    if (!entryId) throw new Error('switch story missing from index');
    const url = new URL(BASE);
    url.search = new URLSearchParams({ mode: 'gpu', force: '1', nav: '0', path: `/story/${entryId}` });
    await gotoReady(page, url.href);
    const key = await page.evaluate(() => window.__scLayout.instances.find((instance) =>
      instance.storyId === 'glisse/switch' && instance.variantId === 'on' && instance.width === 375)?.key);
    if (!key) throw new Error('switch instance missing from layout');
    await center(key);
    await openPlugin('inspector');
    const point = await nodePoint(page, key);
    await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y, { label: 'select switch for inspector' });
    await page.keyboard.up('Shift');
    await page.waitForFunction((k) => window.__scInspector?.key === k, key);
    const selected = await page.evaluate(() => window.__scInspector);
    need('inspector-selection', selected.depth === 1 && selected.key === key, selected);
    await page.screenshot({ path: `${OUT}phase2-inspector.png` });
    const switchPoint = await cellElementPoint(page, key, 'button');
    if (!switchPoint) throw new Error('switch button missing');
    await page.mouse.click(switchPoint.x, switchPoint.y, { clickCount: 2, label: 'drill into switch content' });
    await page.waitForFunction(() => window.__scInspector.depth >= 2);
    const drilled = await page.evaluate(() => window.__scInspector);
    await page.keyboard.press('Escape');
    await page.waitForFunction((length) => window.__scInspector.drill.length === length - 1, drilled.drill.length);
    const escaped = await page.evaluate(() => window.__scInspector);
    need('inspector-drill-escape', drilled.drill.length > 0 && escaped.drill.length === drilled.drill.length - 1, { drilled, escaped });
    await page.click('section[aria-label="インスペクタ"] button[aria-label="閉じる"]');

    await openPlugin('film');
    await page.click('section[aria-label="フィルムストリップ"] button:has-text("録画")');
    await page.waitForFunction(() => window.__scFilmstrip.frames() >= 1);
    await page.mouse.click(switchPoint.x, switchPoint.y, { label: 'toggle switch during recording' });
    await page.waitForFunction(() => window.__scFilmstrip.frames() >= 2);
    await page.click('section[aria-label="フィルムストリップ"] button:has-text("停止")');
    const frames = await page.evaluate(() => window.__scFilmstrip.frames());
    need('filmstrip-frames', frames >= 2, { frames });
    await page.screenshot({ path: `${OUT}phase2-filmstrip.png` });
    await page.click('section[aria-label="フィルムストリップ"] button[aria-label="閉じる"]');

    await openPlugin('vrt');
    await page.waitForFunction(() => !!window.storycanvasVrt, undefined, { timeout: 120000 });
    const captured = await page.evaluate(() => ({ count: window.storycanvasVrt.count, instances: window.__scLayout.instances.length }));
    need('vrt-captured', captured.count > 0 && captured.count === Math.min(100, captured.instances), captured);
    await page.fill('input[aria-label="ベースラインラベル"]', label);
    await page.click('section[aria-label="ビジュアル差分結果"] button:has-text("表示中を保存")');
    const saved = await waitFor(async () => {
      const rows = await baselines();
      return rows.length === captured.count ? rows : null;
    }, { label: 'baseline UI saved', timeout: 120000 });
    need('baseline-ui-save', saved.every((row) => row.pxWidth > 0 && row.pxHeight > 0), { count: saved.length });
    await page.click('section[aria-label="ビジュアル差分結果"] button:text-is("比較")');
    await page.waitForFunction((l) => window.storycanvasBaseline?.label === l, label, { timeout: 120000 });
    const compared = await page.evaluate(() => ({ count: window.storycanvasBaseline.count, changed: window.storycanvasBaseline.changedCount }));
    need('baseline-ui-compare', compared.count === saved.length, compared);
    await page.screenshot({ path: `${OUT}phase2-baseline-diff.png` });

    await gotoReady(page, `${BASE}?mode=gpu&nav=0&lod=0`);
    await page.waitForFunction(() => window.__scLod?.refractOff > 0);
    const overview = await page.evaluate(() => ({ lod: window.__scLod, off: document.querySelectorAll('[data-glisse-refraction="off"]').length }));
    need('overview-refraction', overview.off > 0 && overview.lod.refractOff > 0, overview);
    await page.screenshot({ path: `${OUT}phase2-lod-overview.png` });
    const glassKey = await page.evaluate(() => window.__scLayout.instances.find((instance) =>
      instance.storyId === 'glisse/glass' && instance.width === 768)?.key);
    if (!glassKey) throw new Error('glass instance missing');
    await center(glassKey);
    await page.waitForFunction((k) => document.querySelector(`[data-sc-key="${k}"]`)?.getAttribute('data-glisse-refraction') !== 'off', glassKey);
    const closeup = await page.evaluate(() => window.__scLod);
    need('closeup-refraction', closeup.refractOff < overview.lod.refractOff, closeup);
    await page.screenshot({ path: `${OUT}phase2-lod-closeup.png` });
    await gotoReady(page, `${BASE}?mode=gpu&nav=0&lod=1`);
    await page.waitForFunction(() => window.__scLod?.capturing === 0 && window.__scLod.placeholder > 0);
    const lod = await page.evaluate(() => ({ lod: window.__scLod, errors: window.__scLodErrors ?? [] }));
    need('lod-placeholder', lod.lod.placeholder > 0 && lod.errors.length === 0, lod);
    await page.screenshot({ path: `${OUT}phase2-lod-opt-in.png` });
    await collectDiagnostics(page, diagnostics);
    const ok = checks.every((check) => check.ok) && diagnostics.errors.length === 0 && diagnostics.badResponses.length === 0;
    await fs.writeFile(`${OUT}phase2-ui.json`, JSON.stringify({ ok, checks, diagnostics }, null, 2));
    console.log(JSON.stringify({ ok, checks, diagnostics }, null, 2));
    return { ok };
  } catch (error) {
    await collectDiagnostics(page, diagnostics);
    await page.screenshot({ path: `${OUT}phase2-failure.png` });
    await fs.writeFile(`${OUT}phase2-ui.json`, JSON.stringify({ ok: false, checks, diagnostics, error: String(error) }, null, 2));
    throw error;
  } finally {
    try {
      for (const baseline of await baselines()) {
        const response = await verifyFetch(`${BASE}__storycanvas/baselines/${encodeURIComponent(baseline.id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error(`baseline cleanup: ${response.status}`);
      }
    } finally {
      await finish(task);
    }
  }
}
