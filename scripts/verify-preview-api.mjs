// Phase 10: preview API（setStories/getStoryContext/onStoryRender/awaitStoryVisible）、
// portable stories、モバイル幅の簡易確認（ego lite）。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

const DIR = `${OUT}phase10/`;

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  const failures = [];
  const need = (cond, msg) => {
    if (!cond) failures.push(msg);
  };
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    await gotoReady(page, `${BASE}?mode=dom&path=/story/csf-status-badge--default&nav=0`, { settle: 2500 });
    await collectDiagnostics(page, diag);

    const initial = await page.evaluate(async () => {
      const api = window.__scPreviewApi;
      const composed = window.__scComposeStories(window.__scStories);
      return {
        hasApi: !!api,
        composedStories: Object.keys(composed).length,
        secondary: composed['csf/csf-status-badge']?.Secondary
          ? {
              id: composed['csf/csf-status-badge'].Secondary.id,
              variant: composed['csf/csf-status-badge'].Secondary.args.variant,
              children: composed['csf/csf-status-badge'].Secondary.args.children,
              theme: composed['csf/csf-status-badge'].Secondary.globals.theme,
              hasRender: typeof composed['csf/csf-status-badge'].Secondary.render === 'function',
            }
          : null,
        visibleImmediate: await api.awaitStoryVisible('csf/csf-status-badge', { timeoutMs: 1000 }),
        invisible: await api.awaitStoryVisible('glisse/switch', { timeoutMs: 300 }),
      };
    });
    need(initial.hasApi, 'preview API not exposed');
    need(initial.visibleImmediate === true, 'awaitStoryVisible did not resolve for a mounted story');
    need(initial.invisible === false, 'awaitStoryVisible resolved for an unmounted story');
    need(initial.composedStories > 0, 'composeStories returned no stories');
    need(initial.secondary?.id === 'csf-status-badge--secondary', `portable id: ${initial.secondary?.id}`);
    need(initial.secondary?.variant === 'secondary' && initial.secondary?.children === 'Draft', 'portable args not composed');
    need(initial.secondary?.theme === 'light' && initial.secondary?.hasRender === true, 'portable globals/render missing');

    const events = await page.evaluate(async () => {
      const w = window;
      w.__scPreviewEvents = [];
      w.__scContextHookCalls = [];
      w.__scOffRender = w.__scPreviewApi.onStoryRender((ctx) => {
        w.__scPreviewEvents.push({ storyId: ctx.storyId, variantId: ctx.variantId });
      });
      w.__scOffContext = w.__scPreviewApi.onGetStoryContext((storyId, ctx) => {
        w.__scContextHookCalls.push({ storyId, theme: ctx.globals.theme });
      });
      w.__scRuntime.setFocus('csf/csf-status-badge', 'Secondary');
      const context = w.__scPreviewApi.getStoryContext('csf/csf-status-badge');
      return {
        context: context ? { id: context.id, variant: context.args.variant, theme: context.globals.theme } : null,
      };
    });
    await page.waitForFunction(() => (window.__scPreviewEvents ?? []).some((event) => event.variantId === 'Secondary'), undefined, {
      timeout: 15000,
    });
    const after = await page.evaluate(() => {
      const w = window;
      const before = w.__scLayout.instances.length;
      w.__scPreviewApi.setStories(w.__scStories);
      w.__scOffRender?.();
      w.__scOffContext?.();
      return {
        contextHookCalls: w.__scContextHookCalls,
        events: w.__scPreviewEvents,
        instancesBefore: before,
      };
    });
    await page.waitForFunction((count) => window.__scLayout.instances.length === count, after.instancesBefore, { timeout: 10000 });
    await page.screenshot({ path: `${DIR}preview-api.png` });
    need(events.context?.id === 'csf-status-badge--default', `getStoryContext id: ${events.context?.id}`);
    need(events.context?.variant === 'default', `getStoryContext args: ${events.context?.variant}`);
    need(events.context?.theme === 'light', `getStoryContext theme: ${events.context?.theme}`);
    need(after.contextHookCalls.some((call) => call.storyId === 'csf/csf-status-badge'), 'onGetStoryContext hook not called');
    need(after.events.some((event) => event.variantId === 'Secondary'), 'onStoryRender did not fire on focus change');

    // モバイル幅: 横スクロールが出ないこと、ショートカット一覧が収まること。
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 740, deviceScaleFactor: 1, mobile: true });
    await gotoReady(page, `${BASE}?mode=dom&nav=0&force=1`, { settle: 4000 });
    await collectDiagnostics(page, diag);
    // 一覧の先頭 story が input を autofocus するため、入力中のショートカット抑止
    // （製品仕様）に当たる。Escape で解除し、Escape による再マウントの再 autofocus に
    // 備えて '?' 直前でも blur する。ダイアログが開くことの判定は従来どおり厳格。
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(document.activeElement instanceof HTMLInputElement), undefined, { timeout: 5000 });
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    await page.keyboard.press('?');
    await page.waitForFunction(() => !!document.querySelector('[data-testid="shortcuts-dialog"]'), undefined, { timeout: 5000 });
    const mobile = await page.evaluate(() => {
      const metrics = { innerWidth, innerHeight, scrollWidth: document.body.scrollWidth };
      const dialog = document.querySelector('[data-testid="shortcuts-dialog"]');
      const rect = dialog?.getBoundingClientRect();
      return {
        ...metrics,
        instances: window.__scLayout.instances.length,
        dialog: rect
          ? {
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              left: Math.round(rect.left),
              top: Math.round(rect.top),
              right: Math.round(rect.right),
              bottom: Math.round(rect.bottom),
            }
          : null,
      };
    });
    await page.screenshot({ path: `${DIR}mobile.png` });
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    need(mobile.instances > 0, 'mobile layout mounted no instances');
    need(mobile.scrollWidth <= mobile.innerWidth, `mobile horizontal overflow: ${mobile.scrollWidth} > ${mobile.innerWidth}`);
    need(!!mobile.dialog, 'shortcuts dialog did not open on mobile');
    need(
      !!mobile.dialog &&
        mobile.dialog.left >= 0 &&
        mobile.dialog.top >= 0 &&
        mobile.dialog.right <= mobile.innerWidth &&
        mobile.dialog.bottom <= mobile.innerHeight,
      `shortcuts dialog overflows mobile viewport: ${JSON.stringify(mobile.dialog)}`,
    );
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    await fs.writeFile(
      `${DIR}preview-api.json`,
      JSON.stringify({ at: new Date().toISOString(), initial, context: events.context, after, mobile, errors: diag.errors, extensionErrors: diag.extensionErrors, badResponses: diag.badResponses, failures, ok: failures.length === 0 }, null, 2),
    );
    console.log(JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
    return { ok: failures.length === 0 };
  } finally {
    await finish(task);
  }
}