// Export パネルの UI 検証（ego lite）。10 形式の選択肢・既定 React・生成・形式切替・
// 拡張子・プレビュー・ダウンロード属性を確認する。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, sleep } from './lib/ego-driver.mjs';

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

export async function run(ego) {
  await fs.mkdir(OUT, { recursive: true });
  const { task, page } = await openSpace(ego);
  const out = { formats: [], generated: [], errors: [] };
  try {
    await gotoReady(page, `${BASE}?mode=gpu&tags=csf&force=1`, { settle: 2500 });
    const button = await page.evaluate(() =>
      [...document.querySelectorAll('button')].findIndex((b) => b.textContent?.trim() === 'Export'),
    );
    if (button < 0) throw new Error('Toolbar に Export ボタンがありません');
    await page.evaluate((i) => {
      const b = [...document.querySelectorAll('button')][i];
      b.click();
    }, button);
    await page.waitForFunction('!!document.querySelector(\'section[aria-label="コンポーネントとして保存"]\')', undefined, { timeout: 5000 });

    const dom = await page.evaluate(() => {
      const section = document.querySelector('section[aria-label="コンポーネントとして保存"]');
      const format = section.querySelector('select[aria-label="保存形式"]');
      const story = section.querySelector('select[aria-label="保存するストーリー"]');
      return {
        formats: [...format.options].map((o) => ({ value: o.value, text: o.textContent })),
        selected: format.value,
        stories: story.options.length,
        storyText: story.selectedOptions[0]?.textContent ?? '',
      };
    });
    out.formats = dom.formats;
    out.defaultFormat = dom.selected;
    out.stories = dom.stories;
    out.storyText = dom.storyText;
    if (JSON.stringify(dom.formats.map((f) => f.value)) !== JSON.stringify(EXPECTED.map((e) => e[0]))) {
      out.errors.push(`形式の順序が不一致: ${dom.formats.map((f) => f.value).join(',')}`);
    }
    if (dom.selected !== 'react') out.errors.push(`既定形式が react ではない: ${dom.selected}`);

    for (const [id, ext] of EXPECTED) {
      await page.selectOption('select[aria-label="保存形式"]', id);
      await page.evaluate(() => {
        const s = document.querySelector('section[aria-label="コンポーネントとして保存"]');
        [...s.querySelectorAll('button')].find((b) => b.textContent?.trim() === '生成')?.click();
      });
      await page.waitForFunction(() => {
        const s = document.querySelector('section[aria-label="コンポーネントとして保存"]');
        return !!s?.querySelector('pre');
      }, undefined, { timeout: 8000 }).catch(() => {});
      await sleep(200);
      const r = await page.evaluate(() => {
        const s = document.querySelector('section[aria-label="コンポーネントとして保存"]');
        const tabs = [...s.querySelectorAll('div > button')].map((b) => b.textContent?.trim()).filter(Boolean);
        const pre = s.querySelector('pre');
        const sizes = tabs
          .map((t) => t)
          .filter((t) => /\.[a-z.]+$/i.test(t) && t.includes('.'));
        return { tabs: sizes, bytes: pre ? new Blob([pre.textContent ?? '']).size : 0, head: (pre?.textContent ?? '').slice(0, 80) };
      });
      const matched = r.tabs.some((t) => t.endsWith(ext));
      out.generated.push({ id, ext, files: r.tabs, bytes: r.bytes, head: r.head, extOk: matched });
      if (!matched) out.errors.push(`${id}: ${ext} のファイルタブが無い (${r.tabs.join(',')})`);
      if (r.bytes <= 0) out.errors.push(`${id}: プレビューが空`);
    }

    const attrs = await page.evaluate(() => {
      const s = document.querySelector('section[aria-label="コンポーネントとして保存"]');
      const btn = s.querySelector('button[aria-label="表示中の内容を保存"]');
      return { hasSave: !!btn, label: btn?.getAttribute('aria-label') ?? null };
    });
    out.saveButton = attrs;
    if (!attrs.hasSave) out.errors.push('保存ボタンが無い');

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
