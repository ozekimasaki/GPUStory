// JSON story の動的 DSL（state / when / on / bind）を ego lite で検証する。
// トグル・fetch 結果表示が実際の DOM で動くこと、不正アクションが E_INVALID_SPEC に
// なること、TSX 生成が固定ランタイムを使うことを確認する。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady, OUT } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5201;
const BASE = `http://localhost:${PORT}`;
const STORY = 'gen-verify-dyn';

const SPEC = {
  schemaVersion: 1,
  id: STORY,
  title: 'Dynamic verify',
  tags: ['verify'],
  height: 220,
  state: { checked: false, result: '', error: '' },
  markup: {
    tag: 'div',
    style: { padding: 16, fontFamily: 'system-ui, sans-serif', fontSize: 14, color: '#18181b' },
    children: [
      {
        tag: 'button',
        attrs: { 'data-testid': 'sc-toggle', 'aria-label': 'toggle' },
        text: 'toggle',
        on: { click: [{ type: 'toggle', key: 'checked' }] },
      },
      { tag: 'div', attrs: { 'data-testid': 'sc-on' }, when: 'checked', text: 'ON' },
      { tag: 'div', attrs: { 'data-testid': 'sc-off' }, when: '!checked', text: 'OFF' },
      {
        tag: 'button',
        attrs: { 'data-testid': 'sc-fetch', 'aria-label': 'fetch' },
        text: 'fetch',
        on: {
          click: [
            { type: 'fetch', key: 'result', errorKey: 'error', method: 'GET', url: '/__storycanvas/agent/capabilities' },
          ],
        },
      },
      { tag: 'div', attrs: { 'data-testid': 'sc-result' }, bind: 'result' },
      { tag: 'div', attrs: { 'data-testid': 'sc-error' }, when: 'error', text: 'ERR' },
    ],
  },
  variants: [{ id: 'default', label: 'Default' }],
};

async function post(endpoint, body) {
  const r = await fetch(`${BASE}/__storycanvas/agent${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

export async function run(ego, _args, opts = {}) {
  await fs.mkdir(OUT, { recursive: true });
  const nodePath = opts.node ?? process.execPath;
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  const files = [
    path.join(root, 'src/stories/generated', `${STORY}.story.json`),
    path.join(root, 'src/stories/generated', `${STORY}.story.tsx`),
  ];
  const vite = await startVite({
    root,
    port: PORT,
    node: nodePath,
    env: {
      STORYCANVAS_ALLOW_WRITE: '1',
      STORYCANVAS_ALLOW_SCAFFOLD: '1',
      STORYCANVAS_ALLOW_CODE_GEN: '1',
    },
  });
  let task = null;
  try {
    const created = await post('/scaffold/story', { spec: SPEC, mode: 'json', dryRun: false, reload: false });
    check('create', created.status === 200 && created.body?.storyId === STORY, JSON.stringify(created.body));

    const badAction = await post('/scaffold/story', {
      spec: {
        id: 'gen-verify-bad',
        title: 'Bad',
        markup: { tag: 'div', children: [{ tag: 'button', text: 'x', on: { click: [{ type: 'script', code: 'alert(1)' }] } }] },
        variants: [{ id: 'default' }],
      },
      mode: 'json',
      dryRun: true,
    });
    check('invalid-action-code', badAction.status === 422 && badAction.body?.code === 'E_INVALID_SPEC', JSON.stringify(badAction.body));

    const badOrigin = await post('/scaffold/story', {
      spec: {
        id: 'gen-verify-bad',
        title: 'Bad',
        state: { result: '' },
        markup: {
          tag: 'div',
          children: [{ tag: 'button', text: 'x', on: { click: [{ type: 'fetch', key: 'result', url: 'https://evil.example/x' }] } }],
        },
        variants: [{ id: 'default' }],
      },
      mode: 'json',
      dryRun: true,
    });
    check('invalid-origin-code', badOrigin.status === 422 && badOrigin.body?.code === 'E_INVALID_SPEC', JSON.stringify(badOrigin.body));

    const tsx = await post('/scaffold/story', { spec: SPEC, mode: 'tsx', dryRun: true });
    const tsxText = String(tsx.body?.content ?? '');
    check(
      'tsx-runtime-template',
      tsx.status === 200 && tsxText.includes('StoryRuntimeView') && tsxText.includes('state={'),
      tsx.status,
    );

    const { task: t, page } = await openSpace(ego);
    task = t;
    await gotoReady(page, `${BASE}/?mode=dom&tags=verify&force=1`, { settle: 1500 });

    await page.waitForFunction(
      (story) => window.__scLayout?.instances?.some((i) => i.storyId === story),
      STORY,
      { timeout: 30000 },
    );
    await page.waitForFunction(
      (story) => !!document.querySelector(`[data-sc-key^="${story}/"] [data-testid="sc-toggle"]`),
      STORY,
      { timeout: 20000 },
    );

    const initial = await page.evaluate((story) => {
      const cell = document.querySelector(`[data-sc-key^="${story}/"]`);
      return {
        off: !!cell?.querySelector('[data-testid="sc-off"]'),
        on: !!cell?.querySelector('[data-testid="sc-on"]'),
      };
    }, STORY);
    check('initial-off', initial.off && !initial.on, JSON.stringify(initial));

    await page.evaluate((story) => {
      const cell = document.querySelector(`[data-sc-key^="${story}/"]`);
      cell?.querySelector('[data-testid="sc-toggle"]')?.click();
    }, STORY);
    await page.waitForFunction(
      (story) => !!document.querySelector(`[data-sc-key^="${story}/"] [data-testid="sc-on"]`),
      STORY,
      { timeout: 5000 },
    );
    const toggled = await page.evaluate((story) => {
      const cell = document.querySelector(`[data-sc-key^="${story}/"]`);
      return { off: !!cell?.querySelector('[data-testid="sc-off"]'), on: !!cell?.querySelector('[data-testid="sc-on"]') };
    }, STORY);
    check('toggled-on', toggled.on && !toggled.off, JSON.stringify(toggled));

    await page.evaluate((story) => {
      const cell = document.querySelector(`[data-sc-key^="${story}/"]`);
      cell?.querySelector('[data-testid="sc-fetch"]')?.click();
    }, STORY);
    await page.waitForFunction(
      (story) => {
        const cell = document.querySelector(`[data-sc-key^="${story}/"]`);
        return (cell?.querySelector('[data-testid="sc-result"]')?.textContent ?? '').includes('protocol');
      },
      STORY,
      { timeout: 10000 },
    );
    const fetchText = await page.evaluate(
      (story) => document.querySelector(`[data-sc-key^="${story}/"] [data-testid="sc-result"]`)?.textContent ?? '',
      STORY,
    );
    check('fetch-rendered', fetchText.includes('"protocol"'), fetchText.slice(0, 80));

    await page.screenshot({ path: `${OUT}dynamic.png` });
    await fs.writeFile(`${OUT}dynamic.json`, JSON.stringify(out, null, 2));
    console.log('dynamic checks', out.checks.map((c) => `${c.name}:${c.ok ? 'ok' : 'NG'}`).join(' '));
    console.log('errors', JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (task) await finish(task).catch(() => {});
    await vite.stop();
    for (const file of files) await fs.unlink(file).catch(() => {});
  }
}
