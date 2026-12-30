// 生成 story の削除（delete_story）を ego lite で検証する。
// - gen- 以外は E_FORBIDDEN_PATH、未作成は E_NOT_FOUND、dryRun は何も消さない
// - 削除後に full reload が走り、registry（stories / layout）から消える
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite, verifyFetch } from './lib/verify-server.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5203;
const BASE = `http://localhost:${PORT}`;
const STORY = 'gen-verify-delete';
const STORY_FILE = path.join(root, 'src/stories/generated', `${STORY}.story.json`);
const { dispatch } = await import('../src/core/index.ts');
const { ERROR_CODES } = await import('../src/core/errors.ts');

const SPEC = {
  schemaVersion: 1,
  id: STORY,
  title: 'Delete verify',
  tags: ['verify'],
  height: 140,
  markup: { tag: 'div', children: [{ tag: 'p', text: 'delete me' }] },
  variants: [{ id: 'default', label: 'Default' }],
};

const exists = (file) =>
  fs.stat(file).then(
    () => true,
    () => false,
  );

async function listStories(env) {
  const result = await dispatch('stories', {}, env);
  if (!result.ok) return null;
  try {
    const body = JSON.parse(result.text);
    return Array.isArray(body?.stories) ? body.stories : null;
  } catch {
    return null;
  }
}

export async function run(ego, _args, opts = {}) {
  const nodePath = opts.node ?? process.execPath;
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  const vite = await startVite({
    root,
    port: PORT,
    node: nodePath,
    env: { STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1' },
  });
  let task = null;
  try {
    const created = await verifyFetch(`${BASE}/__storycanvas/agent/scaffold/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec: SPEC, mode: 'json', overwrite: true, reload: false }),
    });
    check('create', created.status === 200, created.status);
    check('file:exists', await exists(STORY_FILE));

    const caps = createServerCaps({ base: BASE, repoDir: root });
    const env = createToolEnv(caps);
    const { task: t, page } = await openSpace(ego, 'storycanvas delete verify');
    task = t;
    await gotoReady(page, `${BASE}/?mode=dom&tags=verify&force=1`, { settle: 1200 });
    await waitFor(async () => await page.evaluate((s) => !!window.__scLayout?.instances?.some((i) => i.storyId === s), STORY));

    const before = await listStories(env);
    check('listed:before', Array.isArray(before) && before.some((s) => s.id === STORY), Array.isArray(before) ? before.length : 'null');

    const guarded = await dispatch('delete_story', { storyId: 'app', dryRun: true }, env);
    check('handwritten:forbidden', guarded.ok === false && guarded.code === ERROR_CODES.FORBIDDEN_PATH, guarded.code);

    const missing = await dispatch('delete_story', { storyId: 'gen-verify-missing', dryRun: true }, env);
    check('missing:not-found', missing.ok === false && missing.code === ERROR_CODES.NOT_FOUND, missing.code);

    const dry = await dispatch('delete_story', { storyId: STORY, dryRun: true }, env);
    const dryBody = dry.ok ? JSON.parse(dry.text) : null;
    check('dry:files', dry.ok && Array.isArray(dryBody?.files) && dryBody.files.length === 1, dry.code);
    check('dry:kept', await exists(STORY_FILE));

    const fired = await dispatch('delete_story', { storyId: STORY, dryRun: false }, env);
    const firedBody = fired.ok ? JSON.parse(fired.text) : null;
    check('delete:ok', fired.ok && firedBody?.reload === 'full', fired.code ?? fired.text?.slice(0, 120));
    check('file:gone', !(await exists(STORY_FILE)));

    // full reload 後の registry から消えていること（ナビゲーション中の evaluate 失敗は待つ）。
    await waitFor(async () => {
      try {
        return await page.evaluate((s) => !window.__scLayout?.instances?.some((i) => i.storyId === s), STORY);
      } catch {
        return false;
      }
    }, { label: 'registry:removed', timeout: 30000 });

    const after = await listStories(env);
    check('listed:after', Array.isArray(after) && !after.some((s) => s.id === STORY), Array.isArray(after) ? after.length : 'null');
    const layoutGone = await page.evaluate((s) => !window.__scLayout?.instances?.some((i) => i.storyId === s), STORY);
    check('layout:gone', layoutGone);

    console.log('delete checks', out.checks.map((c) => `${c.name}:${c.ok ? 'ok' : 'NG'}`).join(' '));
    console.log('errors', JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (task) await finish(task).catch(() => {});
    await vite.stop();
    await fs.unlink(STORY_FILE).catch(() => {});
    await fs.unlink(path.join(root, 'src/stories/generated', `${STORY}.story.tsx`)).catch(() => {});
  }
}
