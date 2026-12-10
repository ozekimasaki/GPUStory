// ドリル操作の検証（ego lite）。ダブルクリックで content へ入る / ラベルが付く / Esc で 1 段戻る。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, sleep } from './lib/ego-driver.mjs';

const PHASE3 = `${OUT}phase3/`;

export async function run(ego) {
  await fs.mkdir(PHASE3, { recursive: true });
  const { task, page } = await openSpace(ego);
  try {
    const key = 'glisse/switch/on/light/375/ja';
    await gotoReady(page, `${BASE}?mode=gpu&lod=0`, { settle: 0 });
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
        const d =
          Math.abs(r.x + r.width / 2 - (inst.rect.x + inst.rect.width / 2)) +
          Math.abs(r.y + r.height / 2 - (inst.rect.y + inst.rect.height / 2));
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
    if (probe.error) return { ok: false, probe };

    await page.evaluate(() => {
      window.__probe = { winClick: 0, winDbl: 0, docCapClick: 0, elClick: 0, elDbl: 0 };
      window.addEventListener('click', () => window.__probe.winClick++, true);
      window.addEventListener('dblclick', () => window.__probe.winDbl++, true);
      document.addEventListener('click', () => window.__probe.docCapClick++, true);
      const el = document.querySelector('[role="switch"]');
      el?.addEventListener('click', () => window.__probe.elClick++);
      el?.addEventListener('dblclick', () => window.__probe.elDbl++);
    });
    await page.mouse.click(probe.sx, probe.sy, { clickCount: 2, label: 'drill double click switch' });
    await sleep(500);
    let afterDbl = await page.evaluate(() => window.__scInspector);
    const probe1 = await page.evaluate(() => window.__probe);
    if (afterDbl.depth === 0) {
      await page.mouse.click(probe.sx, probe.sy, { label: 'drill click 1/2' });
      await sleep(120);
      await page.mouse.click(probe.sx, probe.sy, { label: 'drill click 2/2' });
      await sleep(500);
      afterDbl = await page.evaluate(() => window.__scInspector);
    }
    const probe2 = await page.evaluate(() => window.__probe);
    console.log('probe-events', JSON.stringify({ probe1, probe2 }));
    await page.screenshot({ path: `${PHASE3}w1-drill.png` });
    await page.keyboard.press('Escape');
    await sleep(300);
    const afterEsc = await page.evaluate(() => window.__scInspector);
    console.log('dbl', JSON.stringify(afterDbl), 'esc', JSON.stringify(afterEsc));

    const ok = {
      depthUp: afterDbl.depth >= 2,
      labelled: (afterDbl.drill ?? []).length >= 1,
      escPops: (afterEsc.drill ?? []).length === (afterDbl.drill ?? []).length - 1,
    };
    await fs.writeFile(`${PHASE3}drill.json`, JSON.stringify({ probe, afterDbl, afterEsc, ok }, null, 2));
    console.log('OK', JSON.stringify(ok));
    return { ok: ok.depthUp && ok.labelled && ok.escPops, ...ok };
  } finally {
    await finish(task);
  }
}
