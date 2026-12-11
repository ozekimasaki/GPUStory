// Phase 4: toolbar essentials を検証する。
// globalTypes/toolbars、viewport プリセットと rotate、背景色と grid、measure、outline、
// UI theme、zoom を実 DOM と URL で確認する。fullscreen はブラウザ権限依存のため
// API の有無と押下で例外が出ないことまでを確認する。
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

const DIR = `${OUT}phase4/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function clickTest(page, id) {
  return page.evaluate((testId) => {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!el) return false;
    el.click();
    return true;
  }, id);
}

function snap(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => [...document.querySelectorAll(s)];
    const frame = q('.sc-frame');
    const body = q('.sc-frame-body');
    const content = q('.sc-frame-body .sc-frame-content');
    const child = content?.firstElementChild ?? content;
    const url = new URL(location.href);
    const checked = (id) => q(`[data-testid="${id}"]`)?.getAttribute('aria-checked') === 'true';
    const pressed = (id) => q(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true';
    return {
      frames: qa('.sc-frame').length,
      frame: frame
        ? {
            viewport: frame.getAttribute('data-viewport'),
            rotated: frame.getAttribute('data-viewport-rotated') === '1',
            backgrounds: frame.getAttribute('data-backgrounds'),
            measure: frame.getAttribute('data-measure') === '1',
            outline: frame.getAttribute('data-outline') === '1',
            zoom: frame.getAttribute('data-zoom'),
          }
        : null,
      body: body
        ? {
            width: body.style.width,
            height: body.style.height,
            transform: body.style.transform,
            grid: body.classList.contains('sc-frame-grid'),
            bg: getComputedStyle(body).backgroundColor,
            bgImage: getComputedStyle(body).backgroundImage,
            backdrop: !!body.querySelector('[data-glisse-backdrop]'),
          }
        : null,
      content: content
        ? {
            outlineClass: content.classList.contains('sc-outline'),
            outlineStyle: getComputedStyle(content).outlineStyle,
            childOutline: child ? getComputedStyle(child).outlineStyle : null,
          }
        : null,
      measureText: q('[data-testid="frame-measure"]')?.textContent?.trim() ?? null,
      toolbar: {
        viewport: !!q('[data-testid="toolbar-viewport"]'),
        background: !!q('[data-testid="toolbar-background"]'),
        measure: !!q('[data-testid="toolbar-measure"]'),
        outline: !!q('[data-testid="toolbar-outline"]'),
        uiTheme: !!q('[data-testid="toolbar-ui-theme"]'),
        zoom: !!q('[data-testid="toolbar-zoom"]'),
        fullscreen: !!q('[data-testid="toolbar-fullscreen"]'),
        globalTypes: q('[data-testid="toolbar-global-types"]')?.textContent ?? '',
        measurePressed: pressed('toolbar-measure'),
        outlinePressed: pressed('toolbar-outline'),
        accent: [checked('toolbar-global-accent-0'), checked('toolbar-global-accent-1')],
        uiDark: checked('toolbar-ui-theme-dark'),
        uiLight: checked('toolbar-ui-theme-light'),
        uiSystem: checked('toolbar-ui-theme-system'),
        zoomValue: q('[data-testid="toolbar-zoom"]')?.value ?? null,
      },
      html: {
        dark: document.documentElement.classList.contains('dark'),
        scheme: document.documentElement.style.colorScheme,
        fullscreen: !!document.fullscreenElement,
      },
      globals: url.searchParams.get('globals'),
      toolbarState: window.__scToolbar ?? null,
      errors: (window.__scErrors ?? []).slice(-5),
    };
  });
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas toolbar verify');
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
    const until = (label, predicate, timeout = 10000) =>
      waitFor(async () => predicate(await snap(page)), { label, timeout });

    await ready(withParams({ mode: 'gpu', tags: 'glisse' }));

    // 1. toolbar の各コントロールと preview globalTypes の toolbar が出る。
    const initial = await snap(page);
    need(initial.frames > 0, `frames: ${initial.frames}`);
    need(initial.toolbar.viewport && initial.toolbar.background, 'viewport/background menus missing');
    need(initial.toolbar.measure && initial.toolbar.outline, 'measure/outline toggles missing');
    need(initial.toolbar.uiTheme && initial.toolbar.zoom && initial.toolbar.fullscreen, 'ui theme/zoom/fullscreen missing');
    need(initial.toolbar.globalTypes.includes('accent'), `globalTypes toolbar: ${initial.toolbar.globalTypes}`);
    need(initial.frame?.viewport === 'responsive', `initial viewport: ${initial.frame?.viewport}`);
    need(initial.toolbar.accent[1] === true && initial.toolbar.accent[0] === false, `accent initial: ${initial.toolbar.accent}`);
    need(initial.globals === null || initial.globals === '', `defaults must stay out of URL: ${initial.globals}`);
    await page.screenshot({ path: `${DIR}toolbar-initial.png` });

    // 2. viewport プリセットと rotate。
    await clickTest(page, 'toolbar-viewport');
    await clickTest(page, 'toolbar-viewport-mobile');
    await until('viewport mobile', (s) => s.frame?.viewport === 'mobile' && s.body?.width === '375px' && s.body?.height === '667px');
    let s = await snap(page);
    need(s.globals?.includes('viewport'), `viewport URL: ${s.globals}`);
    need(s.toolbarState?.viewport?.width === 375, `window.__scToolbar viewport: ${JSON.stringify(s.toolbarState?.viewport)}`);

    await clickTest(page, 'toolbar-viewport');
    await clickTest(page, 'toolbar-viewport-rotate');
    await until(
      'viewport rotated',
      (x) => x.frame?.viewport === 'mobile' && x.frame?.rotated === true && x.body?.width === '667px' && x.body?.height === '375px',
    );
    await page.screenshot({ path: `${DIR}viewport-rotate.png` });

    await clickTest(page, 'toolbar-viewport');
    await clickTest(page, 'toolbar-viewport-tablet');
    await until(
      'viewport tablet rotated',
      (x) => x.frame?.viewport === 'tablet' && x.body?.width === '1024px' && x.body?.height === '768px',
    );

    // 3. 背景色と grid。
    await clickTest(page, 'toolbar-background');
    await clickTest(page, 'toolbar-background-light');
    await until(
      'background light',
      (x) => x.frame?.backgrounds === 'solid' && x.body?.bg === 'rgb(255, 255, 255)' && x.body?.backdrop === false,
    );
    s = await snap(page);
    need(s.globals?.includes('backgrounds'), `backgrounds URL: ${s.globals}`);
    await clickTest(page, 'toolbar-background');
    await clickTest(page, 'toolbar-background-grid');
    await until('background grid', (x) => x.frame?.backgrounds === 'grid' && x.body?.grid === true && x.body?.bg === 'rgb(255, 255, 255)');
    await page.screenshot({ path: `${DIR}background-grid.png` });

    // 4. measure: 現在の viewport 寸法を表示する。
    await clickTest(page, 'toolbar-measure');
    await until(
      'measure on',
      (x) => x.frame?.measure === true && x.measureText === '1024 × 768' && x.toolbar.measurePressed === true,
    );
    await clickTest(page, 'toolbar-measure');
    await until('measure off', (x) => x.frame?.measure === false && x.measureText === null);
    await clickTest(page, 'toolbar-measure');
    await until('measure re-on', (x) => x.frame?.measure === true);

    // 5. outline は content と子要素の両方に付く。
    await clickTest(page, 'toolbar-outline');
    await until(
      'outline on',
      (x) =>
        x.frame?.outline === true &&
        x.content?.outlineClass === true &&
        x.content?.outlineStyle === 'solid' &&
        x.content?.childOutline === 'solid' &&
        x.toolbar.outlinePressed === true,
    );
    s = await snap(page);
    need(s.globals?.includes('outline:true'), `outline URL: ${s.globals}`);
    await page.screenshot({ path: `${DIR}measure-outline.png` });
    await clickTest(page, 'toolbar-outline');
    await until('outline off', (x) => x.frame?.outline === false && x.toolbar.outlinePressed === false);

    // 6. UI theme は html の dark / color-scheme と保存値に反映される。
    await clickTest(page, 'toolbar-ui-theme');
    await clickTest(page, 'toolbar-ui-theme-dark');
    await until(
      'ui dark',
      (x) => x.html.dark === true && x.html.scheme === 'dark' && x.toolbarState?.uiTheme === 'dark' && x.toolbar.uiDark,
    );
    await clickTest(page, 'toolbar-ui-theme');
    await clickTest(page, 'toolbar-ui-theme-light');
    await until(
      'ui light',
      (x) => x.html.dark === false && x.html.scheme === 'light' && x.toolbarState?.uiTheme === 'light' && x.toolbar.uiLight,
    );
    await clickTest(page, 'toolbar-ui-theme');
    await clickTest(page, 'toolbar-ui-theme-system');
    await until('ui system', (x) => x.toolbarState?.uiTheme === 'system' && x.toolbar.uiSystem);

    // 7. zoom はフレームの transform と __scToolbar に反映される。
    await page.selectOption('[data-testid="toolbar-zoom"]', '150');
    await until(
      'zoom 150',
      (x) => x.frame?.zoom === '1.5' && x.body?.transform === 'scale(1.5)' && x.toolbarState?.zoom === 1.5,
    );
    await page.selectOption('[data-testid="toolbar-zoom"]', '100');
    await until('zoom 100', (x) => x.frame?.zoom === '1' && x.body?.transform === '');

    // 8. fullscreen ボタンは API を呼び、ブラウザが許す環境では状態が往復する。
    const supportsFullscreen = await page.evaluate(() => typeof document.documentElement.requestFullscreen === 'function');
    need(supportsFullscreen, 'requestFullscreen API missing');
    await page.click('[data-testid="toolbar-fullscreen"]');
    let entered;
    try {
      entered = await waitFor(
        async () => {
          const x = await snap(page);
          return x.html.fullscreen || x.toolbarState?.fullscreen ? x : null;
        },
        { label: 'fullscreen entered', timeout: 800 },
      );
    } catch {
      entered = await snap(page);
    }
    if (entered.html.fullscreen || entered.toolbarState?.fullscreen) {
      await page.evaluate(() => document.exitFullscreen?.().catch(() => {}));
      await until('fullscreen exit', (x) => x.html.fullscreen === false);
    }
    await page.evaluate(() => document.exitFullscreen?.().catch(() => {}));

    // 9. globalTypes の toolbar から accent を切り替える。
    await clickTest(page, 'toolbar-global-accent');
    await clickTest(page, 'toolbar-global-accent-0');
    await until(
      'accent indigo',
      (x) => x.toolbar.accent[0] === true && x.toolbarState?.globals?.accent === 'indigo' && x.globals?.includes('accent'),
    );
    await clickTest(page, 'toolbar-global-accent');
    await clickTest(page, 'toolbar-global-accent-1');
    await until('accent teal', (x) => x.toolbar.accent[1] === true && x.toolbarState?.globals?.accent === 'teal');
    await page.screenshot({ path: `${DIR}accent.png` });

    // 10. 変更を URL に載せたまま reload して復元する。
    const before = await snap(page);
    const href = await page.evaluate(() => location.href);
    const [base, query] = [href.split('?')[0], href.split('?')[1] ?? ''];
    const params = new URLSearchParams(query);
    params.set('mode', 'gpu');
    params.set('tags', 'glisse');
    await ready(`${base}?${params.toString()}`);
    await until(
      'globals restored',
      (x) =>
        x.frame?.viewport === 'tablet' &&
        x.frame?.rotated === true &&
        x.body?.width === '1024px' &&
        x.body?.height === '768px' &&
        x.frame?.backgrounds === 'grid' &&
        x.body?.bg === 'rgb(255, 255, 255)' &&
        x.frame?.measure === true &&
        x.frame?.outline === false &&
        x.toolbar.accent[1] === true,
      15000,
    );
    const restored = await snap(page);
    need(restored.globals === before.globals, `globals changed on reload: ${before.globals} -> ${restored.globals}`);

    // 11. deep link の globals だけで初期状態を作れる。
    await ready(
      withParams({
        mode: 'gpu',
        tags: 'glisse',
        globals: 'viewport:{"value":"desktop"};backgrounds:{"value":"#1a1a1a","grid":true};measure:true;outline:true;accent:"indigo"',
      }),
    );
    try {
      await until(
        'deep link globals',
        (x) =>
          x.frame?.viewport === 'desktop' &&
          x.body?.width === '1280px' &&
          x.body?.height === '800px' &&
          x.body?.bg === 'rgb(26, 26, 26)' &&
          x.body?.grid === true &&
          x.frame?.measure === true &&
          x.measureText === '1280 × 800' &&
          x.frame?.outline === true &&
          x.toolbar.accent[0] === true,
        15000,
      );
    } catch (error) {
      const last = await snap(page);
      failures.push(
        `deep link globals: ${error?.message ?? error} :: ${JSON.stringify({
          frame: last.frame,
          body: last.body,
          measure: last.measureText,
          accent: last.toolbar.accent,
          globals: last.globals,
          errors: last.errors,
        })}`,
      );
    }
    s = await snap(page);
    need(!/theme:|width:|locale:/.test(String(s.globals ?? '')), `axis globals leaked into URL: ${s.globals}`);
    await page.screenshot({ path: `${DIR}deep-link.png` });

    await collectDiagnostics(page, diag);
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      initial: { viewport: initial.frame?.viewport, accent: initial.toolbar.accent },
      viewport: { mobile: '375x667', rotated: '667x375', tablet: '768x1024' },
      background: { light: 'rgb(255, 255, 255)', grid: true },
      measure: { text: '1024 × 768' },
      outline: { content: 'solid', child: 'solid' },
      uiTheme: { dark: true, light: true, system: true },
      zoom: { value: 1.5, transform: 'scale(1.5)' },
      fullscreen: { supported: supportsFullscreen, entered: entered.html.fullscreen },
      globals: { before: before.globals, restored: restored.globals },
      errors: diag.errors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}toolbar-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: diag.errors, badResponses: diag.badResponses }, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
