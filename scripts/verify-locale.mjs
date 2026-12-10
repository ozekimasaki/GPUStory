// ロケール列（ja/en）の展開と、非対応 story が ja のままであることを検証する（ego lite）。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

const DIR = `${OUT}phase5/`;

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    const ready = async (url) => {
      await gotoReady(page, BASE + url, { settle: 2000 });
      await collectDiagnostics(page, diag);
    };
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
    await page.screenshot({ path: `${DIR}locale-matrix.png` });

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
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })),
      localeStory: { count: loc.count, locales: loc.locales, rows: loc.rows, keys: loc.keys },
      buttonFilter: { count: btn.count, allJa: btn.labels.every((l) => l.endsWith(' · ja')) },
      errors: diag.errors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}locale-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
