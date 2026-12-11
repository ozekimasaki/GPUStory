// full reload 後の状態復元（選択・編集・フィルタ）を ego lite で検証する。
// URL から q/tags を落として再読み込みし、sessionStorage だけで同じ表示状態へ戻ること、
// 壊れた JSON を捨てることを確認する。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5204;
const BASE = `http://localhost:${PORT}`;
const { dispatch } = await import('../src/core/index.ts');
const { SESSION_STATE_KEY: SESSION_KEY } = await import('../src/canvas/sessionState.ts');

function parseDescribe(text) {
  const selection = /selection=(\S+)/.exec(text)?.[1] ?? '';
  const q = /\sq=([^\s]*)/.exec(text)?.[1] ?? '';
  return { selection, q };
}

async function describe(env) {
  const result = await dispatch('describe_canvas', {}, env);
  return result.ok ? parseDescribe(result.text) : null;
}

async function layoutKeys(page) {
  return page.evaluate(() => window.__scLayout?.instances?.map((i) => i.key) ?? []);
}

export async function run(ego, _args, opts = {}) {
  const nodePath = opts.node ?? process.execPath;
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  const vite = await startVite({ root, port: PORT, node: nodePath });
  let task = null;
  try {
    const caps = createServerCaps({ base: BASE, repoDir: root });
    const env = createToolEnv(caps);
    const { task: t, page } = await openSpace(ego, 'storycanvas session verify');
    task = t;
    await gotoReady(page, `${BASE}/?mode=dom&force=1`, { settle: 1200 });

    const listed = await dispatch('stories', {}, env);
    const stories = listed.ok ? JSON.parse(listed.text).stories : [];
    // クエリ部分一致で他の story を巻き込まない id を選ぶ。
    const target = stories.find(
      (s) =>
        s.renderedCount > 0 &&
        !stories.some((o) => o.id !== s.id && o.id.toLowerCase().includes(s.id.toLowerCase())),
    );
    check('story:found', !!target, stories.length);
    if (!target) throw new Error('rendered story がありません');
    const tag = (target.tags ?? [])[0] ?? '';

    await dispatch('set_filter', { query: target.id, tags: tag ? [tag] : [] }, env);
    const selected = await dispatch('select_story', { storyId: target.id }, env);
    check('selected:some', selected.ok, selected.code);

    await waitFor(async () => {
      const keys = await layoutKeys(page);
      return keys.length === target.renderedCount && keys.every((k) => k.startsWith(`${target.id}/`));
    }, { label: 'filter:applied', timeout: 15000 });

    await waitFor(async () => {
      try {
        const raw = await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY);
        const snap = JSON.parse(String(raw));
        return !!snap && snap.query === target.id && Array.isArray(snap.selection) && snap.selection.length > 0;
      } catch {
        return false;
      }
    }, { label: 'snapshot:saved', timeout: 10000 });

    const before = await describe(env);
    const beforeKeys = await layoutKeys(page);
    check('before:selection', !!before && before.selection.includes('/'), before?.selection);
    check('before:keys', beforeKeys.length > 0, beforeKeys.length);

    // q/tags を URL から落として full reload する（sessionStorage だけが復元元になる）。
    await gotoReady(page, `${BASE}/?mode=dom&force=1`, { settle: 1200 });

    await waitFor(async () => {
      try {
        const now = await describe(env);
        const keys = await layoutKeys(page);
        return (
          now &&
          now.selection === before.selection &&
          keys.length === beforeKeys.length &&
          keys.every((k, i) => k === beforeKeys[i])
        );
      } catch {
        return false;
      }
    }, { label: 'restore:matched', timeout: 30000 });

    const after = await describe(env);
    const afterKeys = await layoutKeys(page);
    check('selection:restored', after?.selection === before.selection, `${before?.selection} -> ${after?.selection}`);
    check('filter:restored', JSON.stringify(afterKeys) === JSON.stringify(beforeKeys), `${beforeKeys.length} -> ${afterKeys.length}`);
    check('query:restored', after?.q === target.id, after?.q);
    const urlQ = await page.evaluate(() => new URL(location.href).searchParams.get('q') ?? '');
    check('url:resynced', urlQ === target.id, urlQ);

    // セル移動も sessionStorage に保存され、reload 後に同じ座標へ戻ること。
    const editKey = beforeKeys[0];
    const baseRect = await page.evaluate((key) => window.__scLayout.instances.find((i) => i.key === key)?.rect ?? null, editKey);
    const moved = await dispatch('move_cell', { key: editKey, dx: 120, dy: 60 }, env);
    check('node-edit:moved', moved.ok, moved.code);
    const movedRect = await waitFor(async () => {
      const r = await page.evaluate(
        ({ key, storageKey }) => {
          const rect = window.__scNodeRects?.[key] ?? null;
          let saved = null;
          try {
            const raw = sessionStorage.getItem(storageKey);
            saved = raw ? JSON.parse(raw)?.nodeEdits?.[key]?.rect ?? null : null;
          } catch {
            saved = null;
          }
          return { rect, saved };
        },
        { key: editKey, storageKey: SESSION_KEY },
      );
      if (!r.rect || !r.saved) return null;
      if (Math.abs(r.rect.x - (baseRect?.x ?? 0)) < 1 && Math.abs(r.rect.y - (baseRect?.y ?? 0)) < 1) return null;
      if (Math.abs(r.saved.x - r.rect.x) > 0.01 || Math.abs(r.saved.y - r.rect.y) > 0.01) return null;
      return r;
    }, { label: 'node-edit:saved', timeout: 10000 });
    check('node-edit:saved', !!movedRect, movedRect ? `${movedRect.rect.x},${movedRect.rect.y}` : 'not saved');

    await gotoReady(page, `${BASE}/?mode=dom&force=1&edit=1`, { settle: 1200 });
    const restoredRect = await waitFor(async () => {
      const r = await page.evaluate((key) => window.__scNodeRects?.[key] ?? null, editKey);
      return r && Math.abs(r.x - movedRect.rect.x) < 0.01 && Math.abs(r.y - movedRect.rect.y) < 0.01 ? r : null;
    }, { label: 'node-edit:restored', timeout: 15000 });
    check('node-edit:restored', !!restoredRect, restoredRect ? `${restoredRect.x},${restoredRect.y}` : 'not restored');

    // Toolbar Reset は 2 段階確認。sessionStorage と実座標の両方が戻ること。
    // 1Password の拡張オーバーレイが pointer を奪う環境があるため、要素へ直接 click する。
    await page.evaluate(() => document.querySelector('[data-testid="toolbar-reset"]')?.click());
    await waitFor(
      async () =>
        ((await page.evaluate(() => document.querySelector('[data-testid="toolbar-reset"]')?.textContent ?? '')).includes(
          'Reset?',
        )),
      { label: 'toolbar reset armed', timeout: 5000 },
    );
    await page.evaluate(() => document.querySelector('[data-testid="toolbar-reset"]')?.click());
    const resetRect = await waitFor(async () => {
      const r = await page.evaluate(
        ({ key, storageKey }) => {
          const rect = window.__scNodeRects?.[key] ?? null;
          let saved = null;
          try {
            const raw = sessionStorage.getItem(storageKey);
            saved = raw ? JSON.parse(raw) : null;
          } catch {
            saved = null;
          }
          return { rect, saved };
        },
        { key: editKey, storageKey: SESSION_KEY },
      );
      if (r.rect && baseRect && (Math.abs(r.rect.x - baseRect.x) > 0.01 || Math.abs(r.rect.y - baseRect.y) > 0.01)) return null;
      if (r.saved?.nodeEdits?.[editKey]) return null;
      return r;
    }, { label: 'node-edit:reset', timeout: 10000 });
    check('node-edit:reset', !!resetRect, resetRect ? 'cleared' : 'not cleared');

    // 壊れた JSON は捨てて起動できること。
    await page.evaluate((key) => sessionStorage.setItem(key, '{broken'), SESSION_KEY);
    await gotoReady(page, `${BASE}/?mode=dom&force=1`, { settle: 1200 });
    const blank = await describe(env);
    check('broken:discarded', !blank?.selection.includes('/'), blank?.selection);
    const healed = await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY);
    let healedOk = true;
    try {
      JSON.parse(String(healed));
    } catch {
      healedOk = false;
    }
    check('broken:resaved', healedOk, String(healed).slice(0, 40));

    console.log('session checks', out.checks.map((c) => `${c.name}:${c.ok ? 'ok' : 'NG'}`).join(' '));
    console.log('errors', JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (task) await finish(task).catch(() => {});
    await vite.stop();
  }
}
