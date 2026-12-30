// Phase 8: a11y を検証する。axe-core はブラウザ内でだけ実行し、
// Node 単体で axe を走らせたことにはしない。
import fs from 'node:fs/promises';
import {
  BASE,
  OUT,
  openSpace,
  finish,
  gotoReady,
  installDiagnostics,
  createDiagnostics,
  collectDiagnostics,
} from './lib/ego-driver.mjs';
import { waitFor } from './lib/e2e-kit.mjs';

const DIR = `${OUT}phase8/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function snapshot(page) {
  return page.evaluate(() => {
    const q = (selector) => document.querySelector(selector);
    const qa = (selector) => [...document.querySelectorAll(selector)];
    const text = (selector) => q(selector)?.textContent?.trim() ?? null;
    const state = window.__scA11y?.state?.() ?? null;
    const storyId = window.__scNav?.entry?.storyId ?? null;
    return {
      panel: !!q('[data-testid="a11y-panel"]'),
      run: (() => {
        const el = q('[data-testid="a11y-run"]');
        return el ? !el.disabled : false;
      })(),
      summary: text('[data-testid="a11y-summary"]'),
      violations: qa('[data-testid="a11y-violations"] [data-testid^="a11y-violation-"]').map((el) =>
        el.getAttribute('data-testid'),
      ),
      empty: !!q('[data-testid="a11y-empty"]'),
      disabled: !!q('[data-testid="a11y-disabled"]'),
      manual: !!q('[data-testid="a11y-manual"]'),
      idle: !!q('[data-testid="a11y-idle"]'),
      error: text('[data-testid="a11y-error"]'),
      highlighted: qa('.storybook-highlight').length,
      frames: qa('.sc-frame').length,
      storyKey: storyId ? `${storyId}/${window.__scNav?.entry?.variantId}` : null,
      report: storyId && state ? (state.reports[storyId] ?? null) : null,
      status: storyId && state ? (state.statuses[storyId] ?? null) : null,
      variant: window.__scNav?.entry?.variantId ?? null,
    };
  });
}

function click(page, testId) {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return false;
    el.click();
    return true;
  }, testId);
}

async function selectVariant(page, variantId) {
  // select は setter なので戻り値は無い。呼べたことを確認し、切り替え自体は次の waitFor で見る。
  return page.evaluate((variant) => {
    const nav = window.__scNav;
    if (!nav) return false;
    nav.select('demo/a11y', variant);
    return true;
  }, variantId);
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  const diagnostics = createDiagnostics();
  const failures = [];
  const result = { ok: false, failures, errors: [], badResponses: [] };
  const need = (condition, message) => {
    if (!condition) failures.push(message);
  };
  try {
    await installDiagnostics(page);
    await gotoReady(
      page,
      withParams({ mode: 'dom', path: '/story/a11y-demo--violations', panel: 'addon:storybook/a11y/panel' }),
      { settle: 1200 },
    );

    const ready = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.panel && snap.run && snap.variant === 'violations' ? snap : null;
      },
      { label: 'a11y panel ready', timeout: 30000 },
    );
    need(ready.frames > 0, `frames: ${ready.frames}`);
    need(await click(page, 'a11y-run'), 'a11y run clickable');
    const bad = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.status === 'done' && snap.violations.length > 0 ? snap : null;
      },
      { label: 'a11y violations', timeout: 60000 },
    );
    need((bad.report?.violations?.length ?? 0) > 0, 'report should contain violations');
    const ids = bad.violations.map((id) => id.replace('a11y-violation-', ''));
    need(ids.includes('image-alt'), `image-alt missing: ${ids.join(',')}`);
    need(ids.includes('button-name') || ids.includes('label'), `button-name/label missing: ${ids.join(',')}`);
    need(bad.summary?.includes('violations'), `summary: ${bad.summary}`);
    await page.screenshot({ path: `${DIR}a11y-violations.png` });

    const firstNode = await page.evaluate(() => {
      const el = document.querySelector('[data-testid^="a11y-node-"]');
      if (!el) return false;
      el.click();
      return true;
    });
    need(firstNode, 'violation node clickable');
    const lit = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.highlighted > 0 ? snap : null;
      },
      { label: 'a11y highlight', timeout: 10000 },
    );
    need(lit.highlighted > 0, 'highlighted nodes after click: 0');

    need(await selectVariant(page, 'clean'), 'select clean variant');
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.variant === 'clean' && snap.run ? snap : null;
      },
      { label: 'clean variant ready', timeout: 15000 },
    );
    need(await click(page, 'a11y-run'), 'a11y run clickable on clean');
    const clean = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.status === 'done' && snap.summary?.includes('violations 0') ? snap : null;
      },
      { label: 'clean report', timeout: 60000 },
    );
    need((clean.report?.violations?.length ?? -1) === 0, `clean violations: ${clean.report?.violations?.length}`);
    need(clean.empty, 'clean empty state missing');
    await page.screenshot({ path: `${DIR}a11y-clean.png` });

    need(await selectVariant(page, 'disabled'), 'select disabled variant');
    const disabled = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.variant === 'disabled' && snap.disabled ? snap : null;
      },
      { label: 'a11y disabled', timeout: 15000 },
    );
    need(disabled.disabled, 'disabled notice missing');
    need(!disabled.run, 'run button should be hidden when disabled');
    need(await selectVariant(page, 'manual'), 'select manual variant');
    const manual = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.variant === 'manual' && snap.manual ? snap : null;
      },
      { label: 'a11y manual', timeout: 15000 },
    );
    need(manual.manual, 'manual notice missing');

    await gotoReady(page, withParams({ mode: 'dom', cap: '1000' }));
    await page.evaluate(() => {
      window.__scVerifyAa = null;
      void (async () => {
        const { loadAxe, runAxeOn } = await import('/src/a11y/axe.ts');
        const { a11yRoots } = await import('/src/a11y/runner.ts');
        const options = { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } };
        const simplify = (report) => report.violations.map(({ id, impact, nodes }) => ({
          id, impact, nodes: nodes.map(({ target, html, failureSummary }) => ({ target, html, failureSummary })),
        }));
        const axe = await loadAxe();
        const shell = simplify(await axe.run({ include: [document], exclude: [['.sc-frame']] }, options));
        const roots = a11yRoots(null).filter((root) => root.checkVisibility());
        const excluded = [];
        const frames = [];
        for (const root of roots) {
          const frame = root.closest('.sc-frame');
          const key = frame.closest('[data-sc-key]')?.getAttribute('data-sc-key');
          if (!key) throw new Error('AA frame has no instance key');
          if (frame.dataset.storyId === 'demo/a11y' && frame.dataset.variantId === 'violations') {
            excluded.push(key);
            continue;
          }
          frames.push({ key, violations: simplify(await runAxeOn([root], options)) });
        }
        return { shell, frames, excluded, expected: window.__scLayout.instances.length };
      })().then((report) => { window.__scVerifyAa = { report }; }, (error) => { window.__scVerifyAa = { error: String(error) }; });
    });
    await page.waitForFunction(() => window.__scVerifyAa !== null, undefined, { timeout: 240000 });
    const scan = await page.evaluate(() => window.__scVerifyAa);
    if (scan.error) throw new Error(scan.error);
    result.aa = scan.report;
    need(result.aa.frames.length > 0, 'AA gate checked no story frames');
    need(result.aa.excluded.length > 0, 'AA gate intentional violation fixture missing');
    need(result.aa.frames.length + result.aa.excluded.length === result.aa.expected, `AA coverage: ${result.aa.frames.length + result.aa.excluded.length}/${result.aa.expected}`);
    need(result.aa.shell.length === 0, `shell AA violations: ${result.aa.shell.map((v) => v.id).join(',')}`);
    for (const frame of result.aa.frames) {
      need(frame.violations.length === 0, `frame AA violations ${frame.key}: ${frame.violations.map((v) => v.id).join(',')}`);
    }
    await page.screenshot({ path: `${DIR}a11y-shell.png` });

    // 5. GPU モードの frame は content-visibility: hidden で axe が検査できない。
    //    「違反 0」と誤って表示せず、モードの制約を明示する。
    await gotoReady(
      page,
      withParams({ mode: 'gpu', path: '/story/a11y-demo--violations', panel: 'addon:storybook/a11y/panel' }),
      { settle: 1200 },
    );
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.panel && snap.run ? snap : null;
      },
      { label: 'gpu a11y panel ready', timeout: 30000 },
    );
    need(await click(page, 'a11y-run'), 'a11y run clickable on gpu');
    const gpu = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.status === 'error' && snap.error ? snap : null;
      },
      { label: 'gpu a11y guard', timeout: 30000 },
    );
    need((gpu.error ?? '').includes('content-visibility'), `gpu guard message: ${gpu.error}`);

    const final = await collectDiagnostics(page, diagnostics);
    result.errors = final.errors;
    result.badResponses = final.badResponses;
    need(final.errors.length === 0, `console errors: ${final.errors.join(' | ')}`);
    need(final.badResponses.length === 0, `HTTP errors: ${final.badResponses.join(' | ')}`);
    result.ok = failures.length === 0 && final.errors.length === 0 && final.badResponses.length === 0;
    result.violations = ids;
    await fs.writeFile(`${DIR}a11y-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: final.errors, badResponses: final.badResponses }, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}