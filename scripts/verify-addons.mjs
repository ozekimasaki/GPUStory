// Phase 7: addon API を検証する。
// addons.register/add/getChannel、panel/tool/decorator/parameters、hooks、
// channel イベント往復、preset 変換、Highlight addon を実動作で確認する。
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

const DIR = `${OUT}phase7/`;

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
    const addons = window.__scAddons ?? null;
    return {
      addons: addons
        ? {
            revision: addons.revision,
            registered: addons.registered,
            panels: addons.panels,
            tools: addons.tools,
            parameters: addons.parameters,
            decorators: addons.decorators,
            skipped: addons.skipped,
          }
        : null,
      panelTabs: qa('[role="tab"][data-addon-panel]').map((el) => el.getAttribute('data-addon-panel')),
      decoratorWrappers: qa('[data-addon-decorator="demo"]').length,
      frames: qa('.sc-frame').length,
      panelOpen: !!q('[data-testid="panel-body"]'),
      activePanel: q('[role="tabpanel"]')?.getAttribute('aria-label') ?? null,
      story: text('[data-testid="addon-demo-story"]'),
      viewMode: text('[data-testid="addon-demo-mode"]'),
      ping: text('[data-testid="addon-demo-ping"]'),
      count: text('[data-testid="addon-demo-count"]'),
      presetPanelBody: !!q('[data-testid="addon-panel-preset"]'),
      highlighted: qa('.storybook-highlight').length,
      urlPanel: new URL(location.href).searchParams.get('panel'),
      tool: !!q('[data-testid="addon-tool-demo"]'),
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

function clickAddonTab(page, panelId) {
  return page.evaluate((id) => {
    const el = document.querySelector(`[role="tab"][data-addon-panel="${id}"]`);
    if (!el) return false;
    el.click();
    return true;
  }, panelId);
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas addons verify');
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
      withParams({ mode: 'gpu', path: '/story/csf-glass-button--glass', panel: 'addon:demo/panel' }),
      { settle: 1200 },
    );

    // 1. addon 登録と manager への寄与が見える。
    const base = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.addons && snap.panelOpen && snap.presetPanelBody === false ? snap : null;
      },
      { label: 'addon registry ready', timeout: 30000 },
    );
    need(base.addons.registered.includes('demo/addon'), `registered: ${base.addons?.registered?.join(',')}`);
    need(base.addons.registered.includes('storybook/highlight'), 'highlight addon should be registered');
    need(base.panelTabs.includes('demo/panel'), `panel tabs: ${base.panelTabs.join(',')}`);
    need(base.panelTabs.includes('demo/preset-addon/panel'), 'preset addon panel should be in tabs');
    need(base.addons.tools.some((tool) => tool.id === 'demo/tool'), 'tool should be registered');
    need(base.tool, 'toolbar should render addon tool');
    need(base.addons.parameters?.demo?.label === 'Demo parameter', `parameters: ${JSON.stringify(base.addons.parameters)}`);
    need(base.addons.parameters?.demo?.preset === true, 'preset parameters should merge');
    need(base.addons.decorators >= 1, `decorators: ${base.addons.decorators}`);
    need(base.decoratorWrappers > 0, `decorator wrappers: ${base.decoratorWrappers}`);
    need(base.addons.skipped.includes('@storybook/addon-viewport'), `skipped: ${base.addons.skipped.join(',')}`);
    need(base.activePanel === 'Demo', `active panel: ${base.activePanel}`);
    need(base.story === 'csf/csf-glass-button', `panel story hook: ${base.story}`);
    need(base.viewMode === 'story', `useStorybookState viewMode: ${base.viewMode}`);
    need(base.urlPanel === 'addon:demo/panel', `panel URL: ${base.urlPanel}`);
    await page.screenshot({ path: `${DIR}addon-panel.png` });
    result.registry = {
      registered: base.addons.registered,
      panels: base.addons.panels,
      tools: base.addons.tools,
      skipped: base.addons.skipped,
    };

    // 2. tool 押下 → channel イベント → useChannel 側で受信。
    need(await click(page, 'addon-tool-demo'), 'tool button clickable');
    const pinged = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.ping === '1' ? snap : null;
      },
      { label: 'tool channel event', timeout: 10000 },
    );
    need(pinged.ping === '1', `ping after tool: ${pinged.ping}`);

    // 3. 外部 (test) から channel emit しても同じ panel が受ける。
    await page.evaluate(() => window.__scAddons.emit('sc/addons/ping', { from: 'verify' }));
    const pinged2 = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.ping === '2' ? snap : null;
      },
      { label: 'external channel event', timeout: 10000 },
    );
    need(pinged2.ping === '2', `ping after emit: ${pinged2.ping}`);

    // 4. useAddonState は panel を閉じても保持される。
    need(await click(page, 'addon-demo-increment'), 'increment clickable');
    need(await click(page, 'addon-demo-increment'), 'increment clickable twice');
    const counted = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.count === '2' ? snap : null;
      },
      { label: 'addon state count', timeout: 10000 },
    );
    need(counted.count === '2', `addon state: ${counted.count}`);
    need(await click(page, 'panel-toggle'), 'panel collapse clickable');
    await waitFor(
      async () => {
        const snap = await snapshot(page);
        return !snap.panelOpen ? snap : null;
      },
      { label: 'panel collapsed', timeout: 10000 },
    );
    need(await clickAddonTab(page, 'demo/panel'), 'reopen addon panel tab');
    const restored = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.panelOpen && snap.count === '2' ? snap : null;
      },
      { label: 'addon state restored', timeout: 10000 },
    );
    need(restored.count === '2', `addon state after reopen: ${restored.count}`);

    // 5. preset 変換で登録した panel が開ける。
    need(await clickAddonTab(page, 'demo/preset-addon/panel'), 'preset panel tab clickable');
    const preset = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.presetPanelBody && snap.activePanel === 'Preset' ? snap : null;
      },
      { label: 'preset panel body', timeout: 10000 },
    );
    need(preset.presetPanelBody, 'preset panel body missing');

    // 6. Highlight addon: addon-highlight と同じ class と channel イベント。
    const highlighted = await page.evaluate(() => {
      window.__scHighlight.show('.sc-frame');
      return window.__scHighlight.count();
    });
    need(highlighted > 0, `highlighted frames: ${highlighted}`);
    const hl = await snapshot(page);
    need(hl.highlighted === hl.frames, `highlight class count ${hl.highlighted} != frames ${hl.frames}`);
    await page.screenshot({ path: `${DIR}highlight.png` });
    await page.evaluate(() => window.__scAddons.emit('storybook/highlight/reset'));
    const cleared = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.highlighted === 0 ? snap : null;
      },
      { label: 'highlight reset', timeout: 10000 },
    );
    need(cleared.highlighted === 0, `highlight after reset: ${cleared.highlighted}`);
    await page.evaluate(() => window.__scAddons.emit('storybook/highlight/add', '.sc-frame'));
    const added = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.highlighted > 0 && snap.highlighted === snap.frames ? snap : null;
      },
      { label: 'highlight channel add', timeout: 10000 },
    );
    need(added.highlighted === added.frames, `highlight via channel: ${added.highlighted}/${added.frames}`);
    await page.evaluate(() => window.__scAddons.emit('storybook/highlight/remove', '.sc-frame'));
    const removed = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.highlighted === 0 ? snap : null;
      },
      { label: 'highlight channel remove', timeout: 10000 },
    );
    need(removed.highlighted === 0, `highlight after remove: ${removed.highlighted}`);

    const final = await collectDiagnostics(page, diagnostics);
    result.errors = final.errors;
    result.badResponses = final.badResponses;
    need(final.errors.length === 0, `console errors: ${final.errors.join(' | ')}`);
    need(final.badResponses.length === 0, `HTTP errors: ${final.badResponses.join(' | ')}`);
    result.ok = failures.length === 0 && final.errors.length === 0 && final.badResponses.length === 0;
    await fs.writeFile(`${DIR}addons-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: final.errors, badResponses: final.badResponses }, null, 2));
    return result;
  } finally {
    await finish(task);
  }
}