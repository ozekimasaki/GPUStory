// Phase 3: Controls / Actions を検証する。
// 各 control 種別の編集が story DOM と URL に反映されること、if / table の扱い、
// per-key / all reset、no-controls 表示、action ログと Clear、URL 永続化を見る。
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

const DIR = `${OUT}phase3/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function snap(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => [...document.querySelectorAll(s)];
    const cell = qa('.sc-frame-content')[0] ?? null;
    const val = (k) => cell?.querySelector(`[data-control-value="${k}"]`)?.textContent ?? null;
    const text = cell
      ? {
          enabled: val('enabled'),
          label: val('label'),
          count: val('count'),
          level: val('level'),
          variant: val('variant'),
          size: val('size'),
          flags: val('flags'),
          tone: val('tone'),
          due: val('due'),
          config: val('config'),
          upload: val('upload'),
          advancedNote: val('advancedNote'),
          mapped: val('mapped'),
          hiddenNote: val('hiddenNote'),
        }
      : null;
    const inst = window.__scLayout?.instances?.[0];
    const ctx = inst ? window.__scStoryContext(inst.storyKey) : null;
    const ctxArgs = ctx
      ? Object.fromEntries(
          Object.entries(ctx.args)
            .filter(([key]) => key !== 'onClick' && key !== 'onPing')
            .map(([key, value]) => [
              key,
              value instanceof Date
                ? `DateLocal:${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
                    value.getDate(),
                  ).padStart(2, '0')}`
                : value instanceof File
                  ? `File:${value.name}`
                  : value,
            ]),
        )
      : null;
    const p = window.__scPanel ?? null;
    const tab = (id) => {
      const el = q(`[data-testid="panel-tab-${id}"]`);
      return el
        ? {
            selected: el.getAttribute('aria-selected') === 'true',
            count: q(`[data-testid="panel-tab-${id}-count"]`)?.textContent ?? '',
          }
        : null;
    };
    const url = new URL(location.href);
    const rowKeys = qa('[data-testid^="controls-row-"]').map((el) =>
      el.getAttribute('data-testid').slice('controls-row-'.length),
    );
    const checkedOption = (row) => {
      const el = q(`[data-testid="controls-row-${row}"] input:checked`);
      return el ? Number(el.getAttribute('data-option-index')) : null;
    };
    return {
      dock: !!q('[data-testid="panel-dock"]'),
      body: !!q('[data-testid="panel-body"]'),
      tabs: { controls: tab('controls'), actions: tab('actions') },
      panel: p
        ? {
            open: p.open,
            tab: p.tab,
            storyKey: p.storyKey,
            controls: p.controls,
            overridden: p.overridden,
            actions: p.actions,
          }
        : null,
      rowKeys,
      categories: qa('[data-testid="controls-panel"] section').map((el) => el.getAttribute('aria-label')),
      row: {
        enabled: q('#control-enabled')?.checked ?? null,
        label: q('#control-label')?.value ?? null,
        count: q('#control-count')?.value ?? null,
        level: q('#control-level')?.value ?? null,
        variant: q('#control-variant')?.value ?? null,
        size: checkedOption('size'),
        flags: qa('[data-testid="controls-row-flags"] input:checked').map((el) =>
          Number(el.getAttribute('data-option-index')),
        ),
        tone: q('#control-tone')?.value ?? null,
        due: q('#control-due')?.value ?? null,
        config: q('#control-config')?.value ?? null,
        advanced: q('#control-advanced')?.checked ?? null,
      },
      configError: !!q('[data-testid="controls-row-config"] [aria-invalid="true"]'),
      advancedRow: !!q('[data-testid="controls-row-advancedNote"]'),
      uploadName: q('[data-testid="controls-row-upload"] .font-mono')?.textContent ?? '',
      fileInput: !!q('#control-upload'),
      resetAllDisabled: q('[data-testid="controls-reset"]')?.disabled ?? null,
      resetCountDisabled: q('[data-testid="controls-reset-count"]')?.disabled ?? null,
      empty: !!q('[data-testid="controls-empty"]'),
      actionsEmpty: !!q('[data-testid="actions-empty"]'),
      actionNames: qa('[data-testid="action-entry"] [data-testid="action-name"]').map((el) => el.textContent ?? ''),
      actionArgs: qa('[data-testid="action-entry"] [data-testid="action-args"]').map((el) => el.textContent ?? ''),
      text,
      ctxArgs,
      url: {
        path: url.searchParams.get('path'),
        args: url.searchParams.get('args'),
        panel: url.searchParams.get('panel'),
      },
      dialog: !!q('[data-testid="shortcuts-dialog"]'),
      storyKeys: window.__scLayout?.instances?.map((i) => i.storyKey) ?? [],
    };
  });
}

function setNative(page, selector, value, eventName) {
  return page.evaluate(
    ({ sel, next, event }) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      setter?.call(el, next);
      el.dispatchEvent(new Event(event, { bubbles: true }));
      return true;
    },
    { sel: selector, next: value, event: eventName },
  );
}

function clickStory(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(`.sc-frame-content ${sel}`);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
}

/** 最近見たものとツリーの二重表示を避け、ツリー側の entry を選ぶ。 */
function selectEntry(page, id) {
  return page.evaluate((entryId) => {
    const buttons = [...document.querySelectorAll(`[data-entry-id="${entryId}"]`)];
    const tree = buttons.find((el) => !el.closest('[data-testid="sidebar-recent"]'));
    const target = tree ?? buttons[0];
    if (!target) return false;
    target.click();
    return true;
  }, id);
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas controls verify');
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

    await ready(withParams({ mode: 'gpu', tags: 'controls-demo', force: '1' }));

    // tagged index から対象 story の entry id を実データで引く。
    const entries = await page.evaluate(() =>
      (window.__scIndex ?? [])
        .filter((entry) => String(entry.title ?? '').includes('Controls'))
        .map((entry) => ({ id: entry.id, storyId: entry.storyId, variantId: entry.variantId, title: entry.title })),
    );
    const playground = entries.find((entry) => entry.variantId === 'Playground');
    const bare = entries.find((entry) => entry.variantId === 'Empty');
    const mapped = entries.find((entry) => entry.variantId === 'Mapped');
    const regex = entries.find((entry) => entry.variantId === 'RegexActions');
    need(!!playground && !!bare && !!mapped && !!regex, `demo entries: ${JSON.stringify(entries)}`);

    // 1. 初期状態ではパネルは閉じている。
    const closed = await snap(page);
    need(closed.dock, 'panel dock must always be visible');
    need(closed.panel?.open === false && !closed.body, 'panel must start collapsed');
    need(closed.url.panel === null, `panel URL must start empty: ${closed.url.panel}`);

    // 2. Playground を開いて Controls タブを開く。
    await selectEntry(page, playground.id);
    await until('playground focused', (s) => s.panel?.storyKey === `${playground.storyId}/Playground`);
    await page.click('[data-testid="panel-tab-controls"]');
    await until('controls panel open', (s) => s.panel?.open === true && s.panel.tab === 'controls' && s.body);
    const opened = await snap(page);
    need(opened.tabs.controls?.selected === true, 'Controls tab must be selected');
    need(opened.panel.controls.length === opened.rowKeys.length, `count ${opened.panel.controls.length} != rows ${opened.rowKeys.length}`);
    need(
      ['enabled', 'label', 'count', 'level', 'variant', 'size', 'flags', 'tone', 'due', 'config', 'upload', 'advanced'].every(
        (key) => opened.rowKeys.includes(key),
      ),
      `control rows missing: ${opened.rowKeys.join(',')}`,
    );
    need(!opened.rowKeys.includes('advancedNote'), 'if=false rows must be hidden (advancedNote)');
    need(!opened.rowKeys.includes('mapped') && !opened.rowKeys.includes('hiddenNote'), 'table.disable rows must be hidden');
    need(
      ['表示', '数値', '選択', 'その他', '条件'].every((name) => opened.categories.includes(name)),
      `categories: ${opened.categories.join(',')}`,
    );
    need(opened.tabs.controls?.count === String(opened.rowKeys.length), `tab count badge: ${opened.tabs.controls?.count}`);
    need(opened.resetAllDisabled === true, 'Reset must be disabled without overrides');
    await page.screenshot({ path: `${DIR}controls-open.png` });

    // 3. boolean。
    await page.click('#control-enabled');
    await until('boolean edit', (s) => s.text?.enabled === 'false' && s.row.enabled === false);
    const afterBool = await snap(page);
    need(String(afterBool.url.args ?? '').includes('enabled:false'), `boolean URL: ${afterBool.url.args}`);
    need(afterBool.resetAllDisabled === false, 'Reset must enable after an override');

    // 4. number。
    await page.fill('#control-count', '7');
    await until('number edit', (s) => s.text?.count === '7' && s.ctxArgs?.count === 7);
    const afterNumber = await snap(page);
    need(String(afterNumber.url.args ?? '').includes('count:7'), `number URL: ${afterNumber.url.args}`);

    // 5. range はキーボードで 1 step 進める（既定 40、step 5）。
    await page.evaluate(() => document.querySelector('#control-level')?.focus());
    await page.keyboard.press('ArrowRight');
    await until('range edit', (s) => s.text?.level === '45' && s.ctxArgs?.level === 45);
    const afterRange = await snap(page);
    need(String(afterRange.url.args ?? '').includes('level:45'), `range URL: ${afterRange.url.args}`);

    // 6. text。
    await page.fill('#control-label', 'Updated');
    await until('text edit', (s) => s.text?.label === 'Updated' && s.ctxArgs?.label === 'Updated');

    // 7. select（option index を value にしている）。
    await page.selectOption('#control-variant', '2');
    await until('select edit', (s) => s.text?.variant === 'danger' && s.row.variant === '2');
    const afterSelect = await snap(page);
    need(String(afterSelect.url.args ?? '').includes('variant:"danger"'), `select URL: ${afterSelect.url.args}`);

    // 8. inline-radio / inline-check。
    await page.click('[data-testid="controls-row-size"] input[data-option-index="2"]');
    await until('radio edit', (s) => s.text?.size === 'lg' && s.row.size === 2);
    await page.click('[data-testid="controls-row-flags"] input[data-option-index="1"]');
    await until('check edit', (s) => s.text?.flags === 'alpha,beta');
    const afterCheck = await snap(page);
    need(
      Array.isArray(afterCheck.ctxArgs?.flags) && afterCheck.ctxArgs.flags.join(',') === 'alpha,beta',
      `check args: ${JSON.stringify(afterCheck.ctxArgs?.flags)}`,
    );

    // 9. color。
    await setNative(page, '#control-tone', '#ff0000', 'input');
    await until('color edit', (s) => s.text?.tone === '#ff0000' && s.row.tone === '#ff0000');
    const afterColor = await snap(page);
    need(String(afterColor.url.args ?? '').includes('tone:"#ff0000"'), `color URL: ${afterColor.url.args}`);

    // 10. date（ego の fill は date input に効かないため native setter で入力する）。
    await setNative(page, '#control-due', '2026-02-20', 'input');
    await until('date edit', (s) => s.text?.due === '2026-02-20' && s.row.due === '2026-02-20');
    const afterDate = await snap(page);
    need(afterDate.ctxArgs?.due === 'DateLocal:2026-02-20', `date args: ${afterDate.ctxArgs?.due}`);
    need(String(afterDate.url.args ?? '').includes('due:"2026-02-20"'), `date URL: ${afterDate.url.args}`);

    // 11. object は JSON を反映し、不正 JSON はエラー表示のまま値を保つ。
    await page.fill('#control-config', '{"mode":"b","n":2}');
    await until('object edit', (s) => s.text?.config === '{"mode":"b","n":2}');
    await page.fill('#control-config', '{bad');
    await until('object invalid', (s) => s.configError === true && s.text?.config === '{"mode":"b","n":2}');
    await page.evaluate(() => document.querySelector('#control-config')?.blur());
    await until('object error cleared', (s) => s.configError === false);

    // 12. file。
    await fs.writeFile(`${DIR}upload.txt`, 'storycanvas control file\n');
    await page.setInputFiles('#control-upload', `${DIR}upload.txt`);
    await until('file edit', (s) => s.text?.upload === 'upload.txt' && s.uploadName.includes('upload.txt'));

    // 13. if: 条件が false の間は行が出ず、true にすると出る。
    const beforeIf = await snap(page);
    need(beforeIf.advancedRow === false, 'advancedNote must be hidden while if is false');
    await page.click('#control-advanced');
    await until('if row shown', (s) => s.advancedRow === true && s.row.advanced === true);
    await page.fill('#control-advancedNote', 'shown');
    await until('conditional edit', (s) => s.text?.advancedNote === 'shown');
    await page.click('#control-advanced');
    await until('if row hidden', (s) => s.advancedRow === false && s.text?.advancedNote === '-');
    const hiddenIf = await snap(page);
    need(hiddenIf.ctxArgs?.advancedNote === 'shown', `hidden if keeps arg: ${String(hiddenIf.ctxArgs?.advancedNote)}`);
    await page.click('#control-advanced');
    await until('if row reshown', (s) => s.advancedRow === true && s.text?.advancedNote === 'shown');
    await page.screenshot({ path: `${DIR}controls-edited.png` });

    // 14. per-key reset。
    await page.click('[data-testid="controls-reset-count"]');
    await until('per-key reset', (s) => s.text?.count === '3' && !String(s.url.args ?? '').includes('count:'));
    const afterKeyReset = await snap(page);
    need(afterKeyReset.resetCountDisabled === true, 'per-key reset must disable after use');
    need(afterKeyReset.panel.overridden.includes('label'), 'other overrides must survive per-key reset');

    // 15. reset all → すべて既定値に戻り、URL の args は消える。
    await page.click('[data-testid="controls-reset"]');
    await until(
      'reset all',
      (s) =>
        s.url.args === null &&
        s.panel.overridden.length === 0 &&
        s.text?.enabled === 'true' &&
        s.text?.label === 'Hello' &&
        s.text?.count === '3' &&
        s.text?.level === '40' &&
        s.text?.variant === 'primary' &&
        s.text?.size === 'md' &&
        s.text?.flags === 'alpha' &&
        s.text?.tone === '#2563eb' &&
        s.text?.due === '2026-01-15' &&
        s.text?.upload === 'none',
    );
    const resetAll = await snap(page);
    need(resetAll.resetAllDisabled === true, 'Reset must disable after reset all');

    // 16. Controls の無い story は空メッセージ。
    await selectEntry(page, bare.id);
    await until('bare focused', (s) => s.panel?.storyKey === `${bare.storyId}/Empty`);
    await until('no controls', (s) => s.empty === true && s.panel.controls.length === 0);
    need((await snap(page)).tabs.controls?.count === '0', 'controls tab count must be 0');

    // 17. Actions: 空 → クリックで記録 → Clear。
    await selectEntry(page, playground.id);
    await until('playground refocused', (s) => s.panel?.storyKey === `${playground.storyId}/Playground`);
    await page.click('[data-testid="panel-tab-actions"]');
    await until('actions open', (s) => s.panel.open && s.panel.tab === 'actions' && s.url.panel === 'actions');
    const actionsEmpty = await snap(page);
    need(actionsEmpty.actionsEmpty === true, 'actions empty state');
    need(actionsEmpty.actionNames.length === 0, 'actions must start empty for this story');
    await clickStory(page, '[data-controls-trigger]');
    await until('action logged', (s) => s.actionNames.length === 1 && s.actionNames[0] === 'clicked');
    const firstAction = await snap(page);
    need(String(firstAction.actionArgs[0]).includes('alpha'), `action args: ${firstAction.actionArgs[0]}`);
    need(firstAction.panel.actions === 1, `panel action count: ${firstAction.panel.actions}`);
    await clickStory(page, '[data-controls-trigger]');
    await until('second action', (s) => s.actionNames.length === 2);
    await page.evaluate(() => document.querySelector('[data-testid="actions-clear"]')?.click());
    await until('actions cleared', (s) => s.actionsEmpty === true && s.actionNames.length === 0);

    // 18. argTypesRegex と fn() の両方が記録される。
    await selectEntry(page, regex.id);
    await until('regex focused', (s) => s.panel?.storyKey === `${regex.storyId}/RegexActions`);
    await clickStory(page, '[data-controls-trigger]');
    await until('regex clicked', (s) => s.actionNames.includes('clicked'));
    await clickStory(page, '[data-controls-ping]');
    await until('regex onPing', (s) => s.actionNames.includes('onPing'));
    const regexState = await snap(page);
    need(regexState.actionNames.length === 2, `regex actions: ${regexState.actionNames.join(',')}`);
    const pingIndex = regexState.actionNames.indexOf('onPing');
    need(String(regexState.actionArgs[pingIndex] ?? '').includes('pong'), `ping args: ${regexState.actionArgs.join(' | ')}`);
    await page.screenshot({ path: `${DIR}actions.png` });

    // 19. reload 後も story / panel タブが URL から復元される。
    const beforeReload = await snap(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction('window.__scCanvas && window.__scCanvas.getStats().pending === 0', undefined, {
      timeout: 60000,
    });
    await until(
      'panel restored',
      (s) =>
        s.panel?.open === true &&
        s.panel.tab === 'actions' &&
        s.url.path === beforeReload.url.path &&
        s.actionsEmpty === true,
    );

    // 20. `a` で開閉し、URL の panel も追随する。
    await page.keyboard.press('a');
    await until('shortcut closes panel', (s) => s.panel?.open === false && s.url.panel === null);
    await page.keyboard.press('a');
    await until('shortcut reopens panel', (s) => s.panel?.open === true && s.url.panel === 'actions');
    await page.keyboard.press('?');
    await until('shortcuts dialog', (s) => s.dialog === true);
    await page.keyboard.press('Escape');
    await until('shortcuts dialog closed', (s) => s.dialog === false);

    // 21. deep link の args は上書き分だけが URL に残り、値が Controls に反映される。
    await ready(
      withParams({
        mode: 'gpu',
        tags: 'controls-demo',
        path: `/story/${playground.id}`,
        args: 'count:11;enabled:false',
        panel: 'controls',
      }),
    );
    await until(
      'deep link args',
      (s) =>
        s.text?.count === '11' &&
        s.text?.enabled === 'false' &&
        s.row.count === '11' &&
        s.row.enabled === false &&
        s.panel?.open === true &&
        s.panel.tab === 'controls',
      15000,
    );
    const deep = await snap(page);
    need(deep.panel.overridden.sort().join(',') === 'count,enabled', `overridden: ${deep.panel.overridden.join(',')}`);
    need(!String(deep.url.args ?? '').includes('label'), `defaults must not leak into URL args: ${deep.url.args}`);
    need(deep.resetAllDisabled === false, 'deep-linked args count as overrides');
    await page.screenshot({ path: `${DIR}deep-link.png` });

    await collectDiagnostics(page, diag);
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    const result = {
      at: new Date().toISOString(),
      entries: entries.map((entry) => entry.id),
      controls: {
        rows: opened.rowKeys,
        categories: opened.categories,
      },
      edits: {
        boolean: afterBool.text?.enabled,
        number: afterNumber.text?.count,
        range: afterRange.text?.level,
        select: afterSelect.text?.variant,
        flags: afterCheck.ctxArgs?.flags,
        color: afterColor.text?.tone,
        date: afterDate.ctxArgs?.due,
      },
      reset: { perKey: afterKeyReset.text?.count, all: resetAll.url.args },
      actions: { names: regexState.actionNames, args: regexState.actionArgs },
      deepLink: { overridden: deep.panel.overridden, args: deep.url.args },
      errors: diag.errors,
      extensionErrors: diag.extensionErrors,
      badResponses: diag.badResponses,
      failures,
      ok: failures.length === 0,
    };
    await fs.writeFile(`${DIR}controls-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: diag.errors, extensionErrors: diag.extensionErrors, badResponses: diag.badResponses }, null, 2));
    return { ok: result.ok };
  } finally {
    await finish(task);
  }
}
