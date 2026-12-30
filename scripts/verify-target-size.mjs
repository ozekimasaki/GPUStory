import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

export async function run(ego) {
  const { task, page } = await openSpace(ego);
  const checks = [];
  const diagnostics = createDiagnostics();
  let width;
  const record = async (state) => {
    const evidence = await page.evaluate(() => {
      const sizes = [...document.querySelectorAll('button,a[href],input,select,textarea,summary,[role="tab"]')]
        .filter((el) => !el.closest('.sc-frame') && el.checkVisibility() && el.getClientRects().length > 0)
        .map((el) => {
          let target = el;
          if (el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type)) {
            target = [...(el.labels ?? [])].find((label) => label.checkVisibility() &&
              label.getBoundingClientRect().width >= 32 && label.getBoundingClientRect().height >= 32) ?? el;
          }
          const rect = target.getBoundingClientRect();
          return { id: el.dataset.testid ?? el.id ?? '', tag: el.tagName, type: el.type,
            label: el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 80), width: rect.width, height: rect.height };
        });
      const panels = [...document.querySelectorAll('section[aria-label],[role="dialog"]')]
        .filter((el) => !el.closest('.sc-frame') && el.checkVisibility() &&
          (el.getAttribute('role') === 'dialog' || getComputedStyle(el).position === 'fixed'))
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { label: el.getAttribute('aria-label'), left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
            fits: rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1 };
        });
      return { sizes, panels, viewport: { width: innerWidth, height: innerHeight } };
    });
    const failures = evidence.sizes.filter((target) => target.width < 31.9 || target.height < 31.9);
    const check = { width, state, count: evidence.sizes.length, failures, panels: evidence.panels,
      viewport: evidence.viewport, ok: evidence.viewport.width === width && evidence.viewport.height === (width === 375 ? 812 : 900) &&
        evidence.sizes.length > 0 && failures.length === 0 && evidence.panels.every((panel) => panel.fits) };
    checks.push(check);
    console.log(JSON.stringify(check));
    await page.screenshot({ path: `${OUT}target-size-${width}-${state}.png` });
  };
  const toggleMore = async () => {
    await page.focus('[data-testid="toolbar-more"]');
    await page.keyboard.press('Enter');
  };
  const togglePlugin = async (id) => {
    const selector = `[data-testid="toolbar-plugin-${id}"]`;
    const inMenu = await page.evaluate((s) => !!document.querySelector(s)?.closest('details'), selector);
    if (inMenu) await toggleMore();
    await page.focus(selector);
    await page.keyboard.press('Enter');
    if (inMenu) await toggleMore();
  };
  try {
    await fs.mkdir(OUT, { recursive: true });
    await installDiagnostics(page);
    await gotoReady(page, `${BASE}?mode=dom&nav=0`);
    const entry = await page.evaluate(() => window.__scIndex.find((item) => item.title.includes('Controls') && item.variantId === 'Playground'));
    if (!entry) throw new Error('Controls Playground story is missing');
    for (width of [375, 1600, 1920]) {
      await gotoReady(page, `${BASE}?mode=gpu&force=1&nav=0&path=${encodeURIComponent(`/story/${entry.id}`)}`);
      await page.cdp('Emulation.setDeviceMetricsOverride', { width, height: width === 375 ? 812 : 900, deviceScaleFactor: 1, mobile: false });
      await page.waitForFunction((expected) => innerWidth === expected.width && innerHeight === expected.height,
        { width, height: width === 375 ? 812 : 900 });
      const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-testid="panel-dock"] [role="tab"]')].map((el) => el.dataset.testid));
      for (const tab of [null, ...tabs]) {
        if (tab) await page.click(`[data-testid="${tab}"]`);
        if (tab === 'panel-tab-controls') {
          const controls = await page.evaluate(() => document.querySelectorAll('[data-testid="panel-body"] input').length);
          if (controls === 0) throw new Error('Controls panel exposed no input targets');
        }
        await record(tab ?? 'closed');
        const scroll = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="panel-body"]');
          if (!el || el.scrollHeight <= el.clientHeight) return null;
          const rect = el.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, delta: el.scrollHeight };
        });
        if (scroll) {
          await page.mouse.move(scroll.x, scroll.y, { label: 'point at addon panel' });
          await page.mouse.wheel(0, scroll.delta, { label: 'scroll to last panel controls' });
          await page.waitForFunction(() => document.querySelector('[data-testid="panel-body"]').scrollTop > 0);
          await record(`${tab}-scrolled`);
        }
      }
      await toggleMore();
      await record('more-menu');
      const plugins = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="toolbar-plugin-"]')]
        .map((el) => el.dataset.testid.slice('toolbar-plugin-'.length)));
      await toggleMore();
      for (const id of plugins) {
        await togglePlugin(id);
        await page.waitForFunction((plugin) => {
          const button = document.querySelector(`[data-testid="toolbar-plugin-${plugin}"]`);
          const panels = [...document.querySelectorAll('section[aria-label]')].filter((el) => !el.closest('.sc-frame') && getComputedStyle(el).position === 'fixed');
          return button?.getAttribute('aria-pressed') === 'true' && panels.some((el) => el.checkVisibility());
        }, id, { timeout: 120000 });
        await record(`floating-${id}`);
        await page.waitForFunction((plugin) => !document.querySelector(`[data-testid="toolbar-plugin-${plugin}"]`)?.disabled,
          id, { timeout: 120000 });
        const label = await page.evaluate(() => [...document.querySelectorAll('section[aria-label]')]
          .find((el) => !el.closest('.sc-frame') && el.checkVisibility() && getComputedStyle(el).position === 'fixed')?.getAttribute('aria-label'));
        if (!label) throw new Error(`Floating panel is missing: ${id}`);
        await page.focus(`section[aria-label=${JSON.stringify(label)}] button[aria-label="閉じる"]`);
        await page.keyboard.press('Enter');
        await page.waitForFunction((plugin) => document.querySelector(`[data-testid="toolbar-plugin-${plugin}"]`)?.getAttribute('aria-pressed') === 'false', id);
      }
      await page.focus('[data-testid="toolbar-sidebar"]');
      await page.keyboard.press('?');
      await page.waitForSelector('[data-testid="shortcuts-dialog"]');
      await record('shortcuts');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-testid="shortcuts-dialog"]', { state: 'hidden' });
    }
    await collectDiagnostics(page, diagnostics);
    const ok = checks.every((check) => check.ok) && diagnostics.errors.length === 0 && diagnostics.badResponses.length === 0;
    await fs.writeFile(`${OUT}target-size.json`, JSON.stringify({ ok, checks, diagnostics }, null, 2));
    console.log(JSON.stringify({ ok, checks, diagnostics }, null, 2));
    return { ok };
  } catch (error) {
    await collectDiagnostics(page, diagnostics);
    await fs.writeFile(`${OUT}target-size.json`, JSON.stringify({ ok: false, error: String(error), checks, diagnostics }, null, 2));
    throw error;
  } finally {
    await finish(task);
  }
}
