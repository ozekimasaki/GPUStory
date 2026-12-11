// Phase 2: manager navigation（サイドバー / フォーカス / 前後移動 / キーボード / copy / remount）を検証する。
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

const DIR = `${OUT}phase2/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function navState(page) {
  return page.evaluate(() => {
    const nav = window.__scNav ?? null;
    const aside = document.querySelector('[data-testid="sidebar"]');
    const treeEntries = aside ? aside.querySelectorAll('[data-group-id] [data-testid="sidebar-entry"]') : [];
    const flatEntries = aside ? aside.querySelectorAll('[data-testid="sidebar-entry"]') : [];
    const focusBar = document.querySelector('[data-testid="focus-bar"]');
    const url = new URL(location.href);
    const firstCell = document.querySelector('[data-sc-key]');
    return {
      nav: nav
        ? {
            open: nav.open,
            position: nav.position,
            total: nav.total,
            recent: nav.recent,
            collapsed: nav.collapsed,
            sort: nav.sort,
            focus: nav.focus,
            entry: nav.entry,
            remountEpoch: nav.remountEpoch,
          }
        : null,
      sidebar: !!aside,
      treeCount: treeEntries.length,
      flatCount: flatEntries.length,
      groups: aside ? aside.querySelectorAll('[data-testid="sidebar-group"]').length : 0,
      countText: document.querySelector('[data-testid="sidebar-count"]')?.textContent ?? '',
      focusBar: focusBar
        ? {
            title: document.querySelector('[data-testid="focus-title"]')?.textContent ?? '',
            name: document.querySelector('[data-testid="focus-name"]')?.textContent ?? '',
            copied: document.querySelector('[data-testid="focus-copy"]')?.getAttribute('data-copied') ?? '',
            prevDisabled: document.querySelector('[data-testid="focus-prev"]')?.disabled ?? true,
            nextDisabled: document.querySelector('[data-testid="focus-next"]')?.disabled ?? true,
          }
        : null,
      instances: (window.__scLayout?.instances ?? []).length,
      storyIds: [...new Set((window.__scLayout?.instances ?? []).map((i) => i.storyId))],
      url: {
        path: url.searchParams.get('path'),
        nav: url.searchParams.get('nav'),
      },
      firstCell: firstCell ? { key: firstCell.getAttribute('data-sc-key') } : null,
      dialog: !!document.querySelector('[data-testid="shortcuts-dialog"]'),
    };
  });
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas manager nav verify');
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    const failures = [];
    const need = (cond, msg) => {
      if (!cond) failures.push(msg);
    };
    const ready = async (url) => {
      await gotoReady(page, url, { settle: 1000 });
      await collectDiagnostics(page, diag);
    };

    await ready(withParams({ mode: 'gpu', tags: 'csf', force: '1' }));
    // 前回の折りたたみ・最近見たものを消して初期状態にする。
    await page.evaluate(() => localStorage.removeItem('storycanvas.sidebar.v1'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await gotoReady(page, withParams({ mode: 'gpu', tags: 'csf', force: '1' }), { settle: 1000 });
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.sidebar && s.nav?.open && s.treeCount > 0 && s.instances > 0;
      },
      { label: 'sidebar ready', timeout: 20000 },
    );
    const opened = await navState(page);
    need(opened.nav?.open === true, 'sidebar must open by default');
    need(opened.nav && opened.nav.total > 50, `story index total: ${opened.nav?.total}`);
    need(opened.treeCount === opened.nav?.total, `tree entry count ${opened.treeCount} != ${opened.nav?.total}`);
    need(opened.groups > 0, 'tree groups missing');
    need(opened.nav?.recent.length === 0, 'recent must start empty');
    await page.screenshot({ path: `${DIR}sidebar.png` });

    // 1. サイドバーのクリックでフォーカスと URL が変わる。
    await page.click('[data-entry-id="csf-status-badge--default"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.nav?.focus?.storyId === 'csf/csf-status-badge' && s.focusBar?.name === 'Default';
      },
      { label: 'sidebar select', timeout: 10000 },
    );
    const selected = await navState(page);
    need(selected.focusBar?.title === 'CSF/Status Badge', `focus title: ${selected.focusBar?.title}`);
    need(selected.storyIds.length === 1 && selected.storyIds[0] === 'csf/csf-status-badge', `focused stories: ${selected.storyIds.join(',')}`);
    need(selected.url.path === '/story/csf-status-badge--default', `URL path after select: ${selected.url.path}`);
    need(selected.nav?.recent[0] === 'csf/csf-status-badge/Default', `recent head: ${selected.nav?.recent[0]}`);
    need(selected.nav?.position >= 1, 'focus position must be 1-based');
    await page.screenshot({ path: `${DIR}focus.png` });

    // 2. 前後移動（ボタン / j / k）。端では disabled。
    const beforeNext = selected.url.path;
    await page.click('[data-testid="focus-next"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.url.path !== beforeNext;
      },
      { label: 'next story', timeout: 10000 },
    );
    const next = await navState(page);
    need(next.url.path !== beforeNext, 'next button must change path');
    await page.keyboard.press('k');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.url.path === beforeNext;
      },
      { label: 'k returns', timeout: 10000 },
    );
    await page.keyboard.press('j');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.url.path === next.url.path;
      },
      { label: 'j advances', timeout: 10000 },
    );

    // 3. copy link は現在の URL を clipboard へ渡す。
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__copiedLink = text;
          },
        },
      });
      window.__copiedLink = null;
      window.__remountEl = document.querySelector('[data-sc-key]');
    });
    await page.click('[data-testid="focus-copy"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.focusBar?.copied === 'true';
      },
      { label: 'copy feedback', timeout: 5000 },
    );
    const copied = await page.evaluate(() => window.__copiedLink);
    const currentHref = await page.evaluate(() => location.href);
    need(copied === currentHref, `clipboard got ${copied} != ${currentHref}`);
    need(String(copied).includes('path='), 'copied link must include focus path');

    // 4. remount でセル DOM が作り直される（key が変わる）。
    const beforeRemount = await page.evaluate(() => ({
      epoch: window.__scNav?.remountEpoch ?? 0,
      attached: window.__remountEl?.isConnected ?? false,
    }));
    await page.click('[data-testid="focus-remount"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return (s.nav?.remountEpoch ?? 0) > 0;
      },
      { label: 'remount epoch', timeout: 5000 },
    );
    const afterRemount = await page.evaluate(() => ({
      epoch: window.__scNav?.remountEpoch ?? 0,
      attached: window.__remountEl?.isConnected ?? false,
      hasCell: !!document.querySelector('[data-sc-key]'),
    }));
    need(beforeRemount.attached === true, 'old cell must be attached before remount');
    need(afterRemount.attached === false, 'old cell must be detached after remount');
    need(afterRemount.epoch === beforeRemount.epoch + 1, 'remount epoch increment');
    need(afterRemount.hasCell, 'new cell must mount after remount');

    // 5. サイドバー検索はツリーを絞り、Enter で先頭を開く。
    await page.click('[data-testid="sidebar-search"]');
    await page.keyboard.type('Status');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.flatCount > 0 && s.flatCount < s.nav.total;
      },
      { label: 'sidebar filter', timeout: 10000 },
    );
    const filtered = await navState(page);
    // Storybook の index は docs エントリも含むため、Status Badge の 4 story + Docs 1 件。
    need(filtered.flatCount === 5, `filtered entry count: ${filtered.flatCount}`);
    await page.keyboard.press('Enter');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.nav?.focus?.storyId === 'csf/csf-status-badge';
      },
      { label: 'Enter selects first result', timeout: 10000 },
    );

    // 検索をクリアしてツリーへ戻す。
    await page.evaluate(() => {
      const input = document.querySelector('[data-testid="sidebar-search"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (input && setter) {
        setter.call(input, '');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.treeCount === s.nav?.total;
      },
      { label: 'filter cleared', timeout: 10000 },
    );

    // 6. 折りたたみ。
    await page.click('button[data-group-id="CSF/Status Badge"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.nav?.collapsed.includes('CSF/Status Badge') ?? false;
      },
      { label: 'group collapsed', timeout: 5000 },
    );
    const collapsed = await page.evaluate(
      () => !document.querySelector('[data-group-id="CSF/Status Badge"] [data-entry-id="csf-status-badge--default"]'),
    );
    need(collapsed, 'collapsed group children must be hidden');
    await page.click('button[data-group-id="CSF/Status Badge"]');

    // 7. ソート切替。defined では定義順（Status Badge 内は Default, Secondary, ...）になる。
    const orderBefore = await page.evaluate(() =>
      [...document.querySelectorAll('[data-group-id="CSF/Status Badge"] [data-testid="sidebar-entry"]')].map((e) =>
        e.getAttribute('data-entry-id'),
      ),
    );
    await page.evaluate(() => {
      const select = document.querySelector('[data-testid="sidebar-sort"]');
      if (!select) return;
      select.value = 'defined';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.nav?.sort === 'defined';
      },
      { label: 'sort defined', timeout: 5000 },
    );
    const orderAfter = await page.evaluate(() =>
      [...document.querySelectorAll('[data-group-id="CSF/Status Badge"] [data-testid="sidebar-entry"]')].map((e) =>
        e.getAttribute('data-entry-id'),
      ),
    );
    need(JSON.stringify(orderBefore) !== JSON.stringify(orderAfter), 'sort must change entry order');
    need(
      JSON.stringify(orderAfter) ===
        JSON.stringify([
          'csf-status-badge--default',
          'csf-status-badge--secondary',
          'csf-status-badge--outline',
          'csf-status-badge--destructive',
          'csf-status-badge--docs',
        ]),
      `defined order: ${orderAfter.join(',')}`,
    );

    // 8. ショートカット一覧 / Esc。
    await page.keyboard.press('?');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.dialog;
      },
      { label: 'shortcuts open', timeout: 5000 },
    );
    await page.screenshot({ path: `${DIR}shortcuts.png` });
    await page.keyboard.press('Escape');
    await waitFor(
      async () => {
        const s = await navState(page);
        return !s.dialog;
      },
      { label: 'shortcuts close', timeout: 5000 },
    );

    // 9. リロード後もフォーカス・最近見たもの・ソートが残る。
    const beforeReload = await navState(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction('window.__scLayout && window.__scIndex', undefined, { timeout: 30000 });
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.nav?.focus?.storyId === 'csf/csf-status-badge' && s.focusBar;
      },
      { label: 'focus after reload', timeout: 20000 },
    );
    const reloaded = await navState(page);
    need(reloaded.url.path === beforeReload.url.path, 'URL path survives reload');
    need(reloaded.nav?.recent[0] === 'csf/csf-status-badge/Default', 'recent survives reload');
    need(reloaded.nav?.sort === 'defined', 'sort survives reload');

    // 10. サイドバー開閉と URL。
    await page.click('[data-testid="toolbar-sidebar"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return !s.sidebar && s.url.nav === '0';
      },
      { label: 'sidebar closed', timeout: 5000 },
    );
    await page.click('[data-testid="toolbar-sidebar"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return s.sidebar && !s.url.nav;
      },
      { label: 'sidebar reopened', timeout: 5000 },
    );

    // 11. `/` は閉じたサイドバーを開き、検索へフォーカスする。
    await page.click('[data-testid="toolbar-sidebar"]');
    await waitFor(
      async () => {
        const s = await navState(page);
        return !s.sidebar;
      },
      { label: 'sidebar closed again', timeout: 5000 },
    );
    await page.keyboard.press('/');
    await page.waitForFunction(
      'document.activeElement && document.activeElement.getAttribute("data-testid") === "sidebar-search"',
      undefined,
      { timeout: 5000 },
    );
    const slash = await navState(page);
    need(slash.sidebar, 'slash opens sidebar');

    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      opened: {
        total: opened.nav?.total,
        treeCount: opened.treeCount,
        groups: opened.groups,
      },
      selected: selected.url,
      navigation: { next: next.url.path, beforeNext },
      copy: { copied, currentHref },
      remount: { beforeRemount, afterRemount },
      filter: { count: filtered.flatCount },
      slash: { open: slash.sidebar, focused: true },
      sort: { before: orderBefore, after: orderAfter },
      errors: diag.errors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}manager-nav-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: diag.errors, badResponses: diag.badResponses }, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
