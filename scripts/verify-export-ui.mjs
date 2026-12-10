// Export パネルの UI 検証（ego lite）。data-testid / data-format だけで要素を特定し、
// 固定 sleep ではなく条件待ちで生成結果を確認する。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { waitFor } from './lib/e2e-kit.mjs';

const EXPECTED = [
  ['react', '.stories.tsx'],
  ['vue', '.vue'],
  ['svelte', '.svelte'],
  ['astro', '.astro'],
  ['html', '.html'],
  ['contract', '.contract'],
  ['react-native', '.tsx'],
  ['lit', '.ts'],
  ['solid', '.tsx'],
  ['angular', '.component.ts'],
];

const panelState = (page) =>
  page.evaluate(() => {
    const panel = document.querySelector('[data-testid="export-panel"]');
    if (!panel) return null;
    const format = panel.querySelector('[data-testid="export-format"]');
    const story = panel.querySelector('[data-testid="export-story"]');
    const files = [...panel.querySelectorAll('[data-testid^="export-file-"]')].map((b) => ({
      path: b.textContent?.trim() ?? '',
      format: b.getAttribute('data-format') ?? '',
    }));
    const pre = panel.querySelector('[data-testid="export-preview"]');
    return {
      format: panel.getAttribute('data-format') ?? '',
      formats: format ? [...format.options].map((o) => o.value) : [],
      selected: format?.value ?? '',
      stories: story ? story.options.length : 0,
      files,
      bytes: pre ? new Blob([pre.textContent ?? '']).size : 0,
      hasSave: !!panel.querySelector('[data-testid="export-save"]'),
      error: panel.querySelector('[data-testid="export-error"]')?.textContent ?? '',
    };
  });

export async function run(ego) {
  await fs.mkdir(OUT, { recursive: true });
  const { task, page } = await openSpace(ego);
  const out = { formats: [], generated: [], errors: [] };
  try {
    await gotoReady(page, `${BASE}?mode=gpu&tags=csf&force=1`, { settle: 2500 });
    await waitFor(async () => await page.evaluate(() => !!document.querySelector('[data-testid="toolbar-plugin-export"]')), {
      label: 'toolbar:export',
    });
    await page.click('[data-testid="toolbar-plugin-export"]');
    await waitFor(async () => await page.evaluate(() => !!document.querySelector('[data-testid="export-panel"]')), {
      label: 'panel:open',
    });

    const dom = await panelState(page);
    out.formats = dom.formats.map((value) => ({ value }));
    out.defaultFormat = dom.selected;
    out.stories = dom.stories;
    if (JSON.stringify(dom.formats) !== JSON.stringify(EXPECTED.map((e) => e[0]))) {
      out.errors.push(`format order mismatch: ${dom.formats.join(',')}`);
    }
    if (dom.selected !== 'react') out.errors.push(`default format is not react: ${dom.selected}`);

    for (const [id, ext] of EXPECTED) {
      await page.selectOption('[data-testid="export-format"]', id);
      await page.click('[data-testid="export-generate"]');
      await waitFor(
        async () => {
          const s = await panelState(page);
          return !!s && s.format === id && s.files.length > 0 && s.bytes > 0;
        },
        { label: `generated:${id}`, timeout: 15000 },
      );
      const r = await panelState(page);
      const matched = r.files.some((f) => f.path.endsWith(ext) && f.format === id);
      out.generated.push({ id, ext, files: r.files.map((f) => f.path), bytes: r.bytes, extOk: matched });
      if (!matched) out.errors.push(`${id}: missing format attr or tab (${r.files.map((f) => `${f.path}|${f.format}`).join(',')})`);
      if (r.bytes <= 0) out.errors.push(`${id}: empty preview`);
      if (r.error) out.errors.push(`${id}: ${r.error}`);
    }

    const attrs = await panelState(page);
    out.saveButton = { hasSave: attrs.hasSave };
    if (!attrs.hasSave) out.errors.push('save button missing');

    await page.screenshot({ path: `${OUT}export-panel.png` });
    console.log('formats', out.formats.length, out.defaultFormat, 'stories', out.stories);
    for (const g of out.generated) console.log(g.id, g.ext, g.bytes, g.extOk ? 'ok' : 'MISSING');
    console.log('errors', JSON.stringify(out.errors));
    await fs.writeFile(`${OUT}export-ui.json`, JSON.stringify(out, null, 2));
    return { ok: out.errors.length === 0 };
  } finally {
    await finish(task);
  }
}
