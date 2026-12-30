import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

export async function run(ego, args = []) {
  const { task, page } = await openSpace(ego);
  const diagnostics = createDiagnostics();
  const checks = [];
  const suffix = args.includes('--before') ? '-before' : '';
  try {
    await fs.mkdir(OUT, { recursive: true });
    await installDiagnostics(page);
    await gotoReady(page, `${BASE}?mode=dom`);
    const snapshot = () => page.evaluate(() => {
      const card = document.querySelector('[data-testid="empty-state"]');
      const rect = card?.getBoundingClientRect();
      const button = card?.querySelector('button');
      const buttonRect = button?.getBoundingClientRect();
      return {
        reason: card?.getAttribute('data-reason'),
        instances: window.__scLayout.instances.length,
        query: document.querySelector('[data-testid="toolbar-search"]').value,
        visible: !!card && card.checkVisibility(),
        unoccluded: !!rect && [0.1, 0.5, 0.9].every((x) => [0.1, 0.5, 0.9].every((y) =>
          card.contains(document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y)),
        )),
        withinViewport: !!rect && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 56 && rect.bottom <= innerHeight - 32,
        button: buttonRect ? { width: buttonRect.width, height: buttonRect.height } : null,
      };
    });
    for (const [width, height] of [[375, 812], [1600, 900], [1920, 1080]]) {
      await page.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      if (width < 640 && await page.evaluate(() => !!document.querySelector('[data-testid="sidebar"]'))) {
        await page.focus('[data-testid="toolbar-sidebar"]');
        await page.keyboard.press('Space');
        await page.waitForFunction(() => !document.querySelector('[data-testid="sidebar"]'));
      }
      await page.fill('[data-testid="toolbar-search"]', `no-match-${'長い検索語'.repeat(30)}`);
      await page.waitForFunction(() => document.querySelector('[data-testid="empty-state"]')?.getAttribute('data-reason') === 'filter');
      const filtered = await snapshot();
      checks.push({ width, state: 'filter', ok: filtered.visible && filtered.unoccluded && filtered.withinViewport && filtered.instances === 0 && filtered.button?.width >= 32 && filtered.button?.height >= 32, snapshot: filtered });
      await page.click('[data-testid="empty-state"] p:first-child');
      // 拡張機能が tab order に割り込むと固定の Tab/Shift+Tab ではボタンに戻れない。
      // キーボードでボタンに到達するまで Tab し、:focus-visible は従来どおり厳格に判定する。
      for (let i = 0; i < 60; i++) {
        if (await page.evaluate(() => document.activeElement?.matches('[data-testid="empty-state"] button'))) break;
        await page.keyboard.press('Tab');
      }
      await page.waitForFunction(() => document.activeElement?.matches('[data-testid="empty-state"] button:focus-visible'));
      await page.screenshot({ path: `${OUT}empty-filter-${width}${suffix}.png` });
      await page.keyboard.press('Space');
      await page.waitForFunction(() => !document.querySelector('[data-testid="empty-state"]') && window.__scLayout.instances.length > 0);
      const cleared = await snapshot();
      checks.push({ width, state: 'clear', ok: cleared.query === '' && cleared.instances > 0 });

      await page.evaluate(async () => {
        const { storyStore } = await import('/src/stories/store.ts');
        storyStore.set([]);
      });
      await page.waitForFunction(() => document.querySelector('[data-testid="empty-state"]')?.getAttribute('data-reason') === 'no-stories');
      const empty = await snapshot();
      checks.push({ width, state: 'no-stories', ok: empty.visible && empty.unoccluded && empty.withinViewport && empty.instances === 0 && empty.button === null, snapshot: empty });
      await page.screenshot({ path: `${OUT}empty-no-stories-${width}${suffix}.png` });
      await page.evaluate(async () => {
        const { loadStories } = await import('/src/stories/loader.ts');
        loadStories();
      });
      await page.waitForFunction(() => !document.querySelector('[data-testid="empty-state"]') && window.__scLayout.instances.length > 0);
    }
    await collectDiagnostics(page, diagnostics);
    const ok = checks.every((check) => check.ok) && diagnostics.errors.length === 0 && diagnostics.badResponses.length === 0;
    await fs.writeFile(`${OUT}empty-state${suffix}.json`, JSON.stringify({ ok, checks, diagnostics }, null, 2));
    console.log(JSON.stringify({ ok, checks, diagnostics }, null, 2));
    return { ok };
  } finally {
    await finish(task);
  }
}
