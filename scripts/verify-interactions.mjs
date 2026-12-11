// Phase 5: interactions / lifecycle を検証する。
// loaders → DOM、play の成功と step、失敗の記録、beforeEach/afterEach の順序、
// remount での再実行、Interactions パネルの表示を実 DOM と実行ログで確認する。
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

const DIR = `${OUT}phase5/`;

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
    const entries = window.__scInteractions?.entries ?? [];
    return {
      greeting: q('[data-testid="loader-greeting"]')?.textContent?.trim() ?? null,
      mount: q('[data-testid="loader-mount"]')?.textContent?.trim() ?? null,
      input: q('[data-testid="play-input"]') instanceof HTMLInputElement ? q('[data-testid="play-input"]').value : null,
      result: q('[data-testid="play-result"]')?.textContent?.trim() ?? null,
      loading: !!q('[data-testid="story-lifecycle-loading"]'),
      lifecycleError: q('[data-testid="story-lifecycle-error"]')?.textContent?.trim() ?? null,
      entries,
      panel: {
        present: !!q('[data-testid="interactions-panel"]'),
        statuses: qa('[data-testid="interaction-status"]').map((el) => ({
          status: el.getAttribute('data-status'),
          text: el.textContent?.trim() ?? '',
        })),
        steps: qa('[data-testid="interaction-step"]').map((el) => ({
          name: el.querySelector('span')?.textContent?.trim() ?? '',
          status: el.getAttribute('data-status'),
        })),
        errors: qa('[data-testid="interaction-error"]').map((el) => el.textContent?.trim() ?? ''),
      },
      hookTrace: window.__scHookTrace ?? [],
      panelTab: q('[data-testid="panel-tab-interactions"]')?.getAttribute('aria-selected') ?? null,
    };
  });
}

function storyEntry(data, storyKey) {
  return (data.entries ?? []).find((entry) => entry.storyKey === storyKey) ?? null;
}

export async function run(ego) {
  const { task, page } = await openSpace(ego, 'storycanvas interactions verify');
  const diagnostics = createDiagnostics();
  const failures = [];
  const result = { ok: false, failures, errors: [], badResponses: [], steps: [] };
  const need = (condition, message) => {
    if (!condition) failures.push(message);
  };

  try {
    await fs.mkdir(DIR, { recursive: true });
    await installDiagnostics(page);
    diagnostics.errors.length = 0;

    // 1) loader の値が DOM に出て、play の step が成功する。
    await gotoReady(
      page,
      withParams({ mode: 'gpu', path: '/story/demo-interactions--loaded', panel: 'interactions' }),
      { settle: 1000 },
    );
    const loaded = await waitFor(
      async () => {
        const data = await snapshot(page);
        const entry = storyEntry(data, 'csf/demo-interactions/Loaded');
        return data.greeting === 'loader-value' && data.input === 'hello' && entry?.status === 'done' ? data : null;
      },
      { label: 'Loader + play completion' },
    );
    const loadedEntry = storyEntry(loaded, 'csf/demo-interactions/Loaded');
    need(loaded.greeting === 'loader-value', `loader value: ${loaded.greeting}`);
    need(loaded.input === 'hello', `play typed input: ${loaded.input}`);
    need(loaded.result === 'played', `play wrote result: ${loaded.result}`);
    need(loaded.loading === false, 'loading placeholder should be gone');
    need(loadedEntry?.phase === 'done', `lifecycle phase: ${loadedEntry?.phase}`);
    need(
      loadedEntry?.steps?.some((step) => step.name === 'type-name' && step.status === 'done'),
      'type-name step should be done',
    );
    need(
      loadedEntry?.steps?.some((step) => step.name === 'write-result' && step.status === 'done'),
      'write-result step should be done',
    );
    need(loaded.panel.present, 'Interactions panel should render');
    need(loaded.panelTab === 'true', 'Interactions panel tab should be selected');
    need(
      loaded.panel.statuses.some((status) => status.status === 'done'),
      `panel status should show done: ${loaded.panel.statuses.map((status) => status.status).join(' / ')}`,
    );
    need(
      loaded.panel.steps.some((step) => step.name === 'type-name' && step.status === 'done'),
      'panel should list type-name step',
    );
    await page.screenshot({ path: `${DIR}interactions-loaded.png` });
    result.steps.push({ step: 'loaded', entry: loadedEntry, panel: loaded.panel });

    // 2) remount で loader が再実行される（マウント/アンマウント）。
    const beforeMount = Number(loaded.mount);
    await page.click('[data-testid="focus-remount"]');
    const remounted = await waitFor(
      async () => {
        const data = await snapshot(page);
        const entry = storyEntry(data, 'csf/demo-interactions/Loaded');
        return Number(data.mount) > beforeMount && data.input === 'hello' && entry?.status === 'done' ? data : null;
      },
      { label: 'Loader rerun after remount' },
    );
    need(Number(remounted.mount) === beforeMount + 1, `loader mounts after remount: ${remounted.mount}`);
    need(storyEntry(remounted, 'csf/demo-interactions/Loaded')?.run === 2, 'remount should start run 2');
    result.steps.push({ step: 'remount', mount: remounted.mount });

    // 3) play の失敗が step と error に残り、ページは落ちない。
    await gotoReady(
      page,
      withParams({ mode: 'gpu', path: '/story/demo-interactions--playfailure', panel: 'interactions' }),
      { settle: 1000 },
    );
    const failed = await waitFor(
      async () => {
        const data = await snapshot(page);
        const entry = storyEntry(data, 'csf/demo-interactions/PlayFailure');
        return entry?.status === 'error' ? data : null;
      },
      { label: 'Play failure record' },
    );
    const failedEntry = storyEntry(failed, 'csf/demo-interactions/PlayFailure');
    need(failedEntry?.error?.includes('play exploded'), `play error: ${failedEntry?.error}`);
    need(
      failedEntry?.steps?.some((step) => step.name === 'first-step' && step.status === 'done'),
      'first-step should complete before failure',
    );
    need(
      failedEntry?.steps?.some((step) => step.name === 'explode' && step.status === 'error'),
      'explode step should be error',
    );
    need(failed.panel.errors.some((text) => text.includes('play exploded')), 'panel should show play error');
    need(failed.lifecycleError === null, 'play failure should not replace the story with a loader error');
    await page.screenshot({ path: `${DIR}interactions-error.png` });
    result.steps.push({ step: 'failure', entry: failedEntry, errors: failed.panel.errors });

    // 4) beforeEach → play → afterEach の順に実行される。
    await gotoReady(
      page,
      withParams({ mode: 'gpu', path: '/story/demo-interactions--hooks', panel: 'interactions' }),
      { settle: 1000 },
    );
    const hooks = await waitFor(
      async () => {
        const data = await snapshot(page);
        const entry = storyEntry(data, 'csf/demo-interactions/Hooks');
        return entry?.status === 'done' && data.hookTrace.includes('after') ? data : null;
      },
      { label: 'Hook order completion' },
    );
    need(
      hooks.hookTrace.join(',') === 'before,play,after',
      `hook order: ${hooks.hookTrace.join(',')}`,
    );
    result.steps.push({ step: 'hooks', trace: hooks.hookTrace });

    // 5) Clear でログとパネルが空になる。
    await page.click('[data-testid="interactions-clear"]');
    const cleared = await waitFor(
      async () => {
        const data = await snapshot(page);
        return data.entries.length === 0 ? data : null;
      },
      { label: 'Interactions clear' },
    );
    need(cleared.panel.statuses.length === 0, 'clear should remove panel rows');

    const final = await collectDiagnostics(page, diagnostics);
    result.errors = final.errors;
    result.badResponses = final.badResponses;
    need(final.errors.length === 0, `console errors: ${final.errors.join(' | ')}`);
    need(final.badResponses.length === 0, `HTTP errors: ${final.badResponses.join(' | ')}`);
    need(failures.length === 0, `failures: ${failures.join(' | ')}`);
    result.ok = failures.length === 0 && final.errors.length === 0 && final.badResponses.length === 0;

    await fs.writeFile(`${DIR}interactions-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    await finish(task);
  }
}
