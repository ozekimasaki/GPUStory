// CSF（Storybook 互換）ローダの行列展開を検証する（ego lite）。
// 8 variants x 2 themes x 2 widths = 32、decorator / excludeStories / story 名 / height を確認。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

const DIR = `${OUT}phase4/`;

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    await gotoReady(page, `${BASE}?mode=gpu&tags=csf&force=1`, { settle: 2500 });
    await collectDiagnostics(page, diag);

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
    await page.screenshot({ path: `${DIR}csf-matrix.png` });

    const failures = [];
    const need = (cond, msg) => {
      if (!cond) failures.push(msg);
    };
    // 32 = 2 stories x 8 variants x 2 themes x 2 widths。
    // locale フェーズの csf/csf-locale-banner（8）と、Controls デモ
    // （controls-bare 1 + controls-lab 3 = 4）、interactions demo 3 が tags=csf に加わったため合計は 47。
    need(data.count === 47, `expected 47 instances (32 + locale-banner 8 + controls demo 4 + interactions 3), got ${data.count}`);
    need(data.byStory['csf/csf-glass-button'] === 16, `glass-button instances: ${data.byStory['csf/csf-glass-button']}`);
    need(data.byStory['csf/csf-status-badge'] === 16, `status-badge instances: ${data.byStory['csf/csf-status-badge']}`);
    need(data.byStory['csf/csf-locale-banner'] === 8, `locale-banner instances: ${data.byStory['csf/csf-locale-banner']}`);
    need(data.labels.some((l) => l.includes('Outline (custom name)')), 'custom story name (name) missing');
    need(data.labels.some((l) => l.includes('Destructive (storyName)')), 'CSF2 storyName missing');
    need(!data.labels.some((l) => l.includes('sharedArgs')), 'excludeStories failed: sharedArgs expanded');
    need(data.decorators === 16, `decorator wrapped nodes: expected 16, got ${data.decorators}`);
    need(data.heights.some((h) => h.endsWith('=104')), 'story-level storycanvas.height override (104) missing');
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      url: `${BASE}?mode=gpu&tags=csf&force=1`,
      viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })),
      ...data,
      errors: diag.errors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}csf-verify.json`, JSON.stringify(result, null, 2));
    console.log(
      JSON.stringify(
        { ok: result.ok, count: data.count, byStory: data.byStory, decorators: data.decorators, failures, errors: diag.errors },
        null,
        2,
      ),
    );
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
