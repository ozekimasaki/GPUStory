// Phase 1: story model foundation（preview 注釈 / args / globals / argTypes / index / URL）を検証する。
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

const DIR = `${OUT}phase1/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function snapshot(page) {
  return page.evaluate(() => {
    const layout = window.__scLayout;
    const instances = layout?.instances ?? [];
    const first = instances[0];
    const ctx = first ? window.__scStoryContext(first.storyKey) : null;
    const index = window.__scIndex ?? [];
    return {
      count: instances.length,
      storyIds: [...new Set(instances.map((i) => i.storyId))],
      variantIds: [...new Set(instances.map((i) => i.variantId))],
      keys: instances.map((i) => i.key),
      focus: window.__scFocus ?? null,
      indexCount: index.length,
      indexUnique: new Set(index.map((e) => e.id)).size,
      glassEntry: index.find((e) => e.id === 'csf-glass-button--glass') ?? null,
      runtimeEntry: index.find((e) => e.id === 'runtime-args-counter--interactive') ?? null,
      context: ctx
        ? {
            id: ctx.id,
            args: ctx.args,
            argTypes: ctx.argTypes,
            globals: ctx.globals,
            parameters: ctx.parameters,
            theme: ctx.theme,
            width: ctx.width,
            locale: ctx.locale,
            viewMode: ctx.viewMode,
          }
        : null,
      texts: [...document.querySelectorAll('.sc-frame-content')].map((el) => el.textContent ?? ''),
      url: {
        path: new URL(location.href).searchParams.get('path'),
        args: new URL(location.href).searchParams.get('args'),
        globals: new URL(location.href).searchParams.get('globals'),
      },
      preview: window.__scPreview ?? null,
      decorators: document.querySelectorAll('[data-storybook-decorator="glass-button"]').length,
      model: window.__scStoryModel ?? [],
    };
  });
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas story model verify');
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    const failures = [];
    const need = (cond, msg) => {
      if (!cond) failures.push(msg);
    };
    const ready = async (url) => {
      await gotoReady(page, url, { settle: 1200 });
      await collectDiagnostics(page, diag);
    };

    // 1. deep link + args + globals。story index の id で 1 story/variant に絞る。
    await ready(
      withParams({
        mode: 'gpu',
        path: '/story/csf-glass-button--glass',
        args: "children:'Deep link label';variant:'filled'",
        globals: 'accent:pink;storybookPhase:url',
      }),
    );
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.count === 4 && snap.context?.args?.children === 'Deep link label';
      },
      { label: 'deep-link args applied', timeout: 15000 },
    );
    const deep = await snapshot(page);
    await page.screenshot({ path: `${DIR}deep-link.png` });

    need(deep.count === 4, `deep link must show 4 instances, got ${deep.count}`);
    need(deep.storyIds.length === 1 && deep.storyIds[0] === 'csf/csf-glass-button', `story filter: ${deep.storyIds.join(',')}`);
    need(deep.variantIds.length === 1 && deep.variantIds[0] === 'Glass', `variant filter: ${deep.variantIds.join(',')}`);
    need(deep.focus?.storyId === 'csf/csf-glass-button' && deep.focus?.variantId === 'Glass', 'focus state missing');
    need(deep.context?.args?.children === 'Deep link label', `args from URL: ${String(deep.context?.args?.children)}`);
    need(deep.context?.args?.variant === 'filled', `args variant from URL: ${String(deep.context?.args?.variant)}`);
    need(deep.texts.some((t) => t.includes('Deep link label')), 'URL args not rendered in DOM');
    need(deep.context?.argTypes?.variant?.control === 'select', 'argTypes not in context');
    need(deep.context?.globals?.accent === 'pink', `globals from URL: ${String(deep.context?.globals?.accent)}`);
    need(deep.context?.globals?.storybookPhase === 'url', `runtime globals precedence: ${String(deep.context?.globals?.storybookPhase)}`);
    need(deep.context?.parameters?.storybook?.phase === 1, 'preview parameters not merged into context');
    need(deep.context?.viewMode === 'story', 'context.viewMode');
    need(deep.url.path === '/story/csf-glass-button--glass', `URL path not synced: ${deep.url.path}`);
    need(String(deep.url.args ?? '').includes('Deep link label'), `URL args not synced: ${deep.url.args}`);
    need(String(deep.url.globals ?? '').includes('accent'), `URL globals not synced: ${deep.url.globals}`);

    // 2. preview.initialGlobals が context に入る（URL globals 無しで再読み込み）。
    await ready(withParams({ mode: 'gpu', path: '/story/csf-glass-button--glass' }));
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.context?.globals?.accent === 'teal' && snap.context?.globals?.storybookPhase === 'phase1';
      },
      { label: 'preview initialGlobals', timeout: 15000 },
    );
    const initial = await snapshot(page);
    need(initial.context?.globals?.accent === 'teal', `initialGlobals accent: ${String(initial.context?.globals?.accent)}`);
    need(initial.context?.globals?.storybookPhase === 'phase1', 'initialGlobals storybookPhase');
    need(initial.preview?.initialGlobals?.accent === 'teal', 'window.__scPreview initialGlobals');
    need(initial.context?.globals?.theme === 'light' || initial.context?.globals?.theme === 'dark', 'theme axis missing');

    // 3. runtime の setArgs と useArgs が DOM と URL に反映される。
    await ready(withParams({ mode: 'gpu', path: '/story/runtime-args-counter--interactive' }));
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.count === 1 && snap.texts.some((t) => t.includes('Count: 0'));
      },
      { label: 'runtime counter mounted', timeout: 15000 },
    );
    const runtimeEntry = await snapshot(page);
    need(runtimeEntry.runtimeEntry?.storyId === 'runtime/args-counter', 'runtime story index entry missing');
    need(runtimeEntry.context?.argTypes?.count?.control === 'number', 'native argTypes not in context');

    await page.evaluate(() => {
      window.__scRuntime.setArgs('runtime/args-counter', 'interactive', { count: 7, label: 'Ticks' });
    });
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.texts.some((t) => t.includes('Ticks: 7'));
      },
      { label: 'setArgs reflected in DOM', timeout: 10000 },
    );
    const updated = await snapshot(page);
    need(updated.context?.args?.count === 7, `runtime args in context: ${String(updated.context?.args?.count)}`);
    need(String(updated.url.args ?? '').includes('count:7'), `runtime args in URL: ${updated.url.args}`);

    const clicked = await page.evaluate(() => {
      const button = document.querySelector('[data-runtime-counter]');
      if (!button) return false;
      button.click();
      return true;
    });
    need(clicked, 'counter button not found');
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.texts.some((t) => t.includes('Ticks: 8'));
      },
      { label: 'useArgs update reflected in DOM', timeout: 10000 },
    );
    const afterClick = await snapshot(page);
    need(String(afterClick.url.args ?? '').includes('count:8'), `useArgs update in URL: ${afterClick.url.args}`);
    await page.screenshot({ path: `${DIR}runtime.png` });

    // 4. story index は一意で、CSF の decorator 数は従来どおり。
    await ready(withParams({ mode: 'gpu', tags: 'csf', force: '1' }));
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        // 47 = 既存 40（glass-button / status-badge / locale-banner） + Controls デモ 4 + interactions 3。
        return snap.count === 47 && snap.decorators === 16;
      },
      { label: 'CSF matrix intact', timeout: 20000 },
    );
    const csf = await snapshot(page);
    need(csf.indexCount > 0 && csf.indexCount === csf.indexUnique, 'story index ids must be unique');
    need(csf.glassEntry?.storyId === 'csf/csf-glass-button', 'index entry storyId');
    need(csf.glassEntry?.variantId === 'Glass', 'index entry variantId');
    need(csf.glassEntry?.importPath.endsWith('glass-button.stories.tsx'), `index importPath: ${csf.glassEntry?.importPath}`);
    need(csf.model.length > 0, 'window.__scStoryModel empty');
    need(csf.decorators === 16, `CSF decorators: ${csf.decorators}`);
    await page.screenshot({ path: `${DIR}csf.png` });

    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      deep: {
        count: deep.count,
        storyIds: deep.storyIds,
        variantIds: deep.variantIds,
        args: deep.context?.args,
        globals: deep.context?.globals,
        url: deep.url,
      },
      initialGlobals: initial.context?.globals,
      index: { count: csf.indexCount, unique: csf.indexUnique, glass: csf.glassEntry },
      decorators: csf.decorators,
      errors: diag.errors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}story-model-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: diag.errors, badResponses: diag.badResponses }, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
