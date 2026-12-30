// ページ能力の TTL / 離脱通知 / refresh を検証する。
// 1) 開いているページでは live のまま 10 回 export できる
// 2) pagehide 後は capabilities が即時 page:null になり、export が 1.5 秒以内に server へ倒れる
// 3) heartbeat が無い能力は 10 秒で TTL 切れになる
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite, verifyFetch } from './lib/verify-server.mjs';
import { waitFor } from './lib/e2e-kit.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5201;
const STORY_ID = 'gen-verify-stale';
const STORY_REL = `src/stories/generated/${STORY_ID}.story.json`;
const OUT_DIR = 'out/verify-stale';
const { dispatch } = await import('../src/core/index.ts');

const spec = {
  schemaVersion: 1,
  id: STORY_ID,
  title: 'Stale capability card',
  tags: ['verify'],
  height: 180,
  widths: [360],
  state: { checked: false },
  markup: {
    tag: 'section',
    attrs: { 'aria-label': 'Stale card' },
    children: [
      { tag: 'button', attrs: { type: 'button' }, text: 'Toggle', on: { click: [{ type: 'toggle', key: 'checked' }] } },
      { tag: 'p', when: 'checked', text: 'ON' },
      { tag: 'p', when: '!checked', text: 'OFF' },
    ],
  },
  variants: [{ id: 'default', label: 'Default' }],
};

async function cleanup() {
  await Promise.all([
    fs.rm(path.join(root, STORY_REL), { force: true }),
    fs.rm(path.join(root, OUT_DIR), { recursive: true, force: true }),
  ]);
}

const parse = (r) => (r.ok ? JSON.parse(r.text) : null);

export async function run(ego, _args, opts = {}) {
  await cleanup();
  const server = await startVite({
    root,
    port: PORT,
    node: opts.node,
    env: { STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1' },
  });
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  let task = null;
  try {
    const created = await verifyFetch(`${server.base}/__storycanvas/agent/scaffold/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec, mode: 'json', overwrite: true, reload: true }),
    });
    check('story:created', created.status === 200, created.status);

    const caps = createServerCaps({ base: server.base, repoDir: root });
    const env = createToolEnv(caps);
    const opened = await openSpace(ego, 'storycanvas stale capability verify');
    task = opened.task;
    const { page } = opened;
    await gotoReady(page, `${server.base}/?mode=dom&force=1`, { settle: 1200 });

    const liveCaps = await verifyFetch(`${server.base}/__storycanvas/agent/capabilities`).then((r) => r.json());
    check('caps:live', !!liveCaps.page?.clientId && !!liveCaps.page?.bootId, liveCaps.page?.bootId);

    let liveOk = 0;
    for (let i = 0; i < 10; i++) {
      const r = await dispatch(
        'export_to_files',
        { storyId: STORY_ID, formatId: 'react', outDir: OUT_DIR, overwrite: true },
        env,
      );
      const p = parse(r);
      if (p?.source === 'page' && p?.pageDecision === 'live') liveOk++;
    }
    check('live:10', liveOk === 10, liveOk);

    await page.goto('about:blank', { waitUntil: 'domcontentloaded' });
    const closed = await waitFor(async () => {
      const caps = await verifyFetch(`${server.base}/__storycanvas/agent/capabilities`).then((r) => r.json());
      return caps.page === null ? caps : null;
    }, { label: 'caps:closed', timeout: 3000 });
    check('caps:closed', closed.page === null, JSON.stringify(closed.page));

    const t0 = Date.now();
    const after = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, formatId: 'react', outDir: OUT_DIR, overwrite: true },
      env,
    );
    const afterPayload = parse(after);
    const wall = Date.now() - t0;
    check('close:source-server', afterPayload?.source === 'server', afterPayload?.source);
    check('close:page-none', afterPayload?.pageDecision === 'none', afterPayload?.pageDecision);
    check('close:fast', wall < 1500, `${wall}ms (tool ${afterPayload?.elapsedMs ?? '?'}ms)`);
    check('close:elapsed', typeof afterPayload?.elapsedMs === 'number' && afterPayload.elapsedMs < 1500, afterPayload?.elapsedMs);

    // heartbeat の無い能力は TTL で消える。
    const fakeClient = 'verify-stale-client';
    const fakeBoot = 'verify-stale-boot';
    const fake = await verifyFetch(`${server.base}/__storycanvas/agent/page-capabilities`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocol: liveCaps.protocol,
        kinds: ['tool'],
        hasExportBuild: true,
        clientId: fakeClient,
        bootId: fakeBoot,
      }),
    });
    check('ttl:published', fake.status === 200, fake.status);
    const fresh = await verifyFetch(`${server.base}/__storycanvas/agent/capabilities`).then((r) => r.json());
    check('ttl:fresh', fresh.page?.clientId === fakeClient, fresh.page?.clientId);
    await new Promise((r) => setTimeout(r, 10400)); // hygiene-allow: raw-sleep — TTL 10 秒の経過そのものを検証する
    const stale = await verifyFetch(`${server.base}/__storycanvas/agent/capabilities`).then((r) => r.json());
    check('ttl:expired', stale.page === null, JSON.stringify(stale.page));
    check('ttl:diagnostic', stale.pageStale?.clientId === fakeClient && stale.pageStale?.ageMs >= 10000, JSON.stringify(stale.pageStale));
    await verifyFetch(`${server.base}/__storycanvas/agent/page-capabilities?clientId=${encodeURIComponent(fakeClient)}`, {
      method: 'DELETE',
    });

    console.log('CHECKS ' + JSON.stringify(out.checks, null, 2));
    console.log('ERRORS ' + JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (task) await finish(task).catch(() => {});
    await server.stop();
    await cleanup();
  }
}