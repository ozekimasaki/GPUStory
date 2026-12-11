// computed style スナップショットの E2E。
// 1) 描画済み TSX story を live export し、snapshot が保存される
// 2) ページを落としても export_to_files が 1.5 秒以内に server / static で全形式を返す
// 3) live のツリーと snapshot のツリーが一致する
// 4) ソース / app.css の変更で snapshot が無効になり、復元で再び有効になる
// 5) 上限超過の保存は拒否され、既存 snapshot が残る
// 6) ページが開いていても mode:static は snapshot を優先し、live DOM に落ちない
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5202;
const STORY_ID = 'gen-verify-snapshot';
const SOURCE = `src/stories/generated/${STORY_ID}.story.tsx`;
const CSS = 'src/styles/app.css';
const LIVE_DIR = 'out/verify-snapshot/live';
const SERVER_DIR = 'out/verify-snapshot/server';
const REAL_DIR = 'out/verify-snapshot/real';
// 実ストーリー（ID に '/' を含む TSX / CSF）でも同じ経路を通ることを確かめる。
// animated variant はページ側でも live セルを持たないことがあるため、
// 全 variant が描画される story を選ぶ。
const REAL_STORIES = ['glisse/checkbox', 'csf/csf-glass-button'];
const { dispatch } = await import('../src/core/index.ts');

const spec = {
  schemaVersion: 1,
  id: STORY_ID,
  title: 'Snapshot probe card',
  tags: ['verify'],
  height: 180,
  widths: [360],
  markup: {
    tag: 'section',
    attrs: { class: 'probe-card', 'data-probe': 'snapshot' },
    style: { padding: '12px', display: 'flex', gap: '8px', 'flex-direction': 'column' },
    children: [
      { tag: 'h2', text: 'Snapshot probe' },
      {
        tag: 'p',
        style: { margin: '0', color: 'rgb(113, 113, 122)' },
        children: [{ tag: 'strong', text: 'Computed' }, { tag: 'span', text: ' style must survive' }],
      },
      { tag: 'button', attrs: { type: 'button' }, style: { background: 'rgb(24, 24, 27)', color: 'white' }, text: 'Continue' },
    ],
  },
  variants: [
    { id: 'default', label: 'Default' },
    {
      id: 'compact',
      label: 'Compact',
      markup: {
        tag: 'section',
        attrs: { class: 'probe-card', 'data-probe': 'compact' },
        style: { padding: '6px', display: 'flex', gap: '4px' },
        children: [{ tag: 'p', text: 'Compact body' }],
      },
    },
  ],
};

const parse = (r) => (r.ok ? JSON.parse(r.text) : null);

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const formatCount = (payload) => new Set((payload?.files ?? []).map((file) => file.formatId)).size;

async function readTree(dir) {
  const files = {};
  const walk = async (current) => {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(abs);
      else if (entry.isFile()) files[path.relative(dir, abs)] = await fs.readFile(abs, 'utf8');
    }
  };
  await walk(dir);
  return files;
}

async function snapshotList(base, includeTree = false, storyId = STORY_ID) {
  const q = includeTree ? '?include=tree' : '';
  return fetch(`${base}/__storycanvas/agent/export/snapshot/${encodeURIComponent(storyId)}${q}`).then((r) => r.json());
}

async function deleteSnapshots(base, storyId) {
  await fetch(`${base}/__storycanvas/agent/export/snapshot/${encodeURIComponent(storyId)}`, { method: 'DELETE' });
}

async function waitPageGone(base) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const caps = await fetch(`${base}/__storycanvas/agent/capabilities`).then((r) => r.json());
    if (!caps.page) return true;
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50)); // hygiene-allow: raw-sleep
  }
}

export async function run(ego, _args, opts = {}) {
  const cssBefore = await fs.readFile(path.join(root, CSS), 'utf8');
  let sourceBefore = '';
  const out = { checks: [], errors: [] };
  const check = (name, ok, detail) => {
    out.checks.push({ name, ok, detail: detail ?? null });
    if (!ok) out.errors.push(`${name}: ${detail ?? ''}`);
  };
  let task = null;
  const server = await startVite({
    root,
    port: PORT,
    node: opts.node,
    env: {
      STORYCANVAS_ALLOW_WRITE: '1',
      STORYCANVAS_ALLOW_SCAFFOLD: '1',
      STORYCANVAS_ALLOW_CODE_GEN: '1',
    },
  });
  try {
    await fs.rm(path.join(root, LIVE_DIR), { recursive: true, force: true });
    await fs.rm(path.join(root, SERVER_DIR), { recursive: true, force: true });
    await fs.rm(path.join(root, SOURCE), { force: true });
    await fetch(`${server.base}/__storycanvas/agent/export/snapshot/${encodeURIComponent(STORY_ID)}`, {
      method: 'DELETE',
    });
    const created = await fetch(`${server.base}/__storycanvas/agent/scaffold/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec, mode: 'tsx', overwrite: true, reload: true }),
    });
    check('story:created', created.status === 200, created.status);
    sourceBefore = await fs.readFile(path.join(root, SOURCE), 'utf8');

    const caps = createServerCaps({ base: server.base, repoDir: root });
    const env = createToolEnv(caps);
    const opened = await openSpace(ego, 'storycanvas snapshot verify');
    task = opened.task;
    const { page } = opened;
    const url = `${server.base}/?mode=dom&force=1&q=${encodeURIComponent(STORY_ID)}`;
    await gotoReady(page, url, { settle: 1500 });

    const liveModel = await page.evaluate((storyId) => {
      const hook = window.__scExport;
      if (!hook?.build) return null;
      return hook.build(storyId, 'live');
    }, STORY_ID);
    check('live:model', !!liveModel && liveModel.mode === 'live' && liveModel.variants.some((v) => v.tree), liveModel?.mode);

    const live = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, all: true, outDir: LIVE_DIR, overwrite: true },
      env,
    );
    const livePayload = parse(live);
    check('live:export', livePayload?.source === 'page' && livePayload?.mode === 'live', livePayload?.source);
    check('live:10-formats', formatCount(livePayload) === 10, formatCount(livePayload));
    check('live:snapshot-note', (livePayload?.notes ?? []).some((n) => typeof n === 'string' && n.startsWith('snapshot:')), livePayload?.notes?.slice(-1));

    const stored = await snapshotList(server.base, true);
    check('snapshot:source-path', typeof stored.records?.[0]?.sourcePath === 'string', stored.records?.[0]?.sourcePath);
    check('snapshot:saved', stored.count === liveModel.variants.length, `${stored.count}/${liveModel.variants.length}`);
    check('snapshot:no-invalid', (stored.invalid ?? []).length === 0, stored.invalid);

    let sameTrees = true;
    let treeDetail = '';
    for (const record of stored.records ?? []) {
      const liveVariant = liveModel.variants.find((v) => v.id === record.variant.id);
      const same = canonical(liveVariant?.tree ?? null) === canonical(record.variant.tree ?? null);
      if (!same) {
        sameTrees = false;
        treeDetail = record.variant.id;
        break;
      }
    }
    check('snapshot:tree-equal', sameTrees, treeDetail);

    // 描画済みページが開いていても、mode:static は live DOM ではなく snapshot を使う。
    const explicit = await dispatch('export_component', { storyId: STORY_ID, all: true, mode: 'static' }, env);
    const explicitPayload = parse(explicit);
    check('static:explicit-mode', explicitPayload?.mode === 'static', explicitPayload?.mode);
    check('static:explicit-10-formats', explicitPayload?.output?.length === 10, explicitPayload?.output?.length);
    check(
      'static:explicit-snapshot-note',
      (explicitPayload?.notes ?? []).some((n) => typeof n === 'string' && n.startsWith('snapshot:')),
      explicitPayload?.notes,
    );

    // 実 story（TSX / CSF、ID に '/' を含む）でも live export で snapshot が保存される。
    for (const realId of REAL_STORIES) {
      const encoded = encodeURIComponent(realId);
      await deleteSnapshots(server.base, realId);
      await gotoReady(page, `${server.base}/?mode=dom&force=1&q=${encoded}`, { settle: 1500 });
      const realModel = await page.evaluate((id) => {
        try {
          return window.__scExport?.build?.(id, 'live') ?? null;
        } catch {
          return null;
        }
      }, realId);
      check(
        `real:live-model:${realId}`,
        !!realModel && realModel.variants.length > 0 && realModel.variants.every((v) => v.tree),
        realModel?.variants?.length,
      );
      const realLive = await dispatch(
        'export_to_files',
        { storyId: realId, all: true, outDir: `${REAL_DIR}/${realId.replace(/\//g, '__')}/live`, overwrite: true },
        env,
      );
      const realLivePayload = parse(realLive);
      check(
        `real:live-export:${realId}`,
        realLivePayload?.source === 'page' && realLivePayload?.mode === 'live' && formatCount(realLivePayload) === 10,
        `${realLivePayload?.source}/${formatCount(realLivePayload)} notes=${JSON.stringify(realLivePayload?.notes?.slice(-2))}`,
      );
      const realStored = await snapshotList(server.base, false, realId);
      check(
        `real:saved:${realId}`,
        realStored.count === realModel?.variants.length && (realStored.invalid ?? []).length === 0,
        `${realStored.count}/${realModel?.variants.length} invalid=${JSON.stringify(realStored.invalid)}`,
      );
    }

    await page.goto('about:blank', { waitUntil: 'domcontentloaded' });
    check('page:closed', await waitPageGone(server.base));

    const t0 = Date.now();
    const serverExport = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, all: true, outDir: SERVER_DIR, overwrite: true },
      env,
    );
    const wall = Date.now() - t0;
    const payload = parse(serverExport);
    check('server:export', payload?.source === 'server' && payload?.mode === 'static', `${payload?.source}/${payload?.mode}`);
    check('server:page-none', payload?.pageDecision === 'none', payload?.pageDecision);
    check('server:10-formats', formatCount(payload) === 10, formatCount(payload));
    check('server:fast', wall < 1500, `${wall}ms (tool ${payload?.elapsedMs ?? '?'}ms)`);
    check('server:snapshot-note', (payload?.notes ?? []).some((n) => typeof n === 'string' && n.startsWith('snapshot:')), payload?.notes);

    const liveFiles = await readTree(path.join(root, LIVE_DIR));
    const serverFiles = await readTree(path.join(root, SERVER_DIR));
    check('files:live-written', Object.keys(liveFiles).length > 0, Object.keys(liveFiles).length);
    check('files:server-written', Object.keys(serverFiles).length > 0, Object.keys(serverFiles).length);
    const liveNames = Object.keys(liveFiles).sort();
    const serverNames = Object.keys(serverFiles).sort();
    check('files:same-set', JSON.stringify(liveNames) === JSON.stringify(serverNames), `${liveNames.length}/${serverNames.length}`);
    const changed = liveNames.filter((name) => liveFiles[name] !== serverFiles[name]);
    check('files:same-bytes', changed.length === 0, changed.slice(0, 3));

    // ページ無しでも実 story の snapshot から同じ 10 形式・同じバイト列が出る。
    for (const realId of REAL_STORIES) {
      const slug = realId.replace(/\//g, '__');
      const startedAt = Date.now();
      const replay = await dispatch(
        'export_to_files',
        { storyId: realId, all: true, outDir: `${REAL_DIR}/${slug}/server`, overwrite: true },
        env,
      );
      const wall = Date.now() - startedAt;
      const replayPayload = parse(replay);
      check(
        `real:server-export:${realId}`,
        replayPayload?.source === 'server' && replayPayload?.mode === 'static' && formatCount(replayPayload) === 10,
        `${replayPayload?.source}/${replayPayload?.mode}/${formatCount(replayPayload)}`,
      );
      check(`real:fast:${realId}`, wall < 1500, `${wall}ms`);
      const liveSet = await readTree(path.join(root, REAL_DIR, slug, 'live'));
      const serverSet = await readTree(path.join(root, REAL_DIR, slug, 'server'));
      const names = Object.keys(liveSet).sort();
      check(
        `real:same-set:${realId}`,
        JSON.stringify(names) === JSON.stringify(Object.keys(serverSet).sort()),
        `${names.length}/${Object.keys(serverSet).length}`,
      );
      const diff = names.filter((name) => liveSet[name] !== serverSet[name]);
      check(`real:same-bytes:${realId}`, diff.length === 0, diff.slice(0, 3));
    }

    // ソース変更で fingerprint が変わり、snapshot は使われない。
    await fs.writeFile(path.join(root, SOURCE), `${sourceBefore}\n// snapshot invalidation probe\n`);
    const invalidated = await snapshotList(server.base);
    check('invalidate:source', invalidated.count === 0 && (invalidated.invalid ?? []).length > 0, invalidated.invalid?.length);
    const blocked = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, all: true, outDir: SERVER_DIR, overwrite: true },
      env,
    );
    check('invalidate:source-disabled', !blocked.ok && blocked.code === 'E_DISABLED', blocked.code);
    await fs.writeFile(path.join(root, SOURCE), sourceBefore);
    const restored = await snapshotList(server.base);
    check('invalidate:source-restored', restored.count === liveModel.variants.length, restored.count);

    // グローバル CSS の変更でも無効になる。
    await fs.writeFile(path.join(root, CSS), `${cssBefore}\n/* snapshot invalidation probe */\n`);
    const cssInvalidated = await snapshotList(server.base);
    check('invalidate:css', cssInvalidated.count === 0 && (cssInvalidated.invalid ?? []).length > 0, cssInvalidated.invalid?.length);
    await fs.writeFile(path.join(root, CSS), cssBefore);
    const cssRestored = await snapshotList(server.base);
    check('invalidate:css-restored', cssRestored.count === liveModel.variants.length, cssRestored.count);

    // 上限超過は 413 で拒否し、既存 snapshot を残す。
    const baseRecord = cssRestored.records[0];
    const huge = {
      schema: 1,
      storyId: STORY_ID,
      capturedAt: new Date().toISOString(),
      sourcePath: baseRecord.sourcePath,
      environment: { uaMajor: '140', viewport: { width: 1600, height: 900, dpr: 1 } },
      story: baseRecord.story,
      variants: [
        {
          variantIndex: 99,
          variant: {
            ...baseRecord.variant,
            id: 'huge',
            label: 'Huge',
            tree: {
              tag: 'div',
              attrs: { 'data-a': 'x'.repeat(190000), 'data-b': 'y'.repeat(190000) },
              styles: {},
              children: [],
            },
          },
        },
      ],
    };
    const rejected = await fetch(`${server.base}/__storycanvas/agent/export/snapshot`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(huge),
    });
    const rejectedBody = await rejected.json().catch(() => null);
    check('limit:rejected', rejected.status === 413 && rejectedBody?.code === 'E_TOO_LARGE', `${rejected.status}/${rejectedBody?.code}`);
    const afterReject = await snapshotList(server.base);
    check('limit:existing-intact', afterReject.count === liveModel.variants.length, afterReject.count);

    console.log('CHECKS ' + JSON.stringify(out.checks, null, 2));
    console.log('ERRORS ' + JSON.stringify(out.errors));
    return { ok: out.errors.length === 0 };
  } finally {
    if (sourceBefore) await fs.writeFile(path.join(root, SOURCE), sourceBefore).catch(() => {});
    await fs.writeFile(path.join(root, CSS), cssBefore).catch(() => {});
    if (task) await finish(task).catch(() => {});
    await server.stop();
    await fs.rm(path.join(root, LIVE_DIR), { recursive: true, force: true });
    await fs.rm(path.join(root, SERVER_DIR), { recursive: true, force: true });
    await fs.rm(path.join(root, REAL_DIR), { recursive: true, force: true });
    await fs.rm(path.join(root, SOURCE), { force: true });
    await fs.rm(path.join(root, `.storycanvas/export-snapshots/v1/${STORY_ID}`), { recursive: true, force: true });
    await deleteSnapshots(server.base, STORY_ID).catch(() => {});
    for (const realId of REAL_STORIES) {
      await deleteSnapshots(server.base, realId).catch(() => {});
    }
    for (const parent of ['glisse', 'csf']) {
      await fs.rm(path.join(root, '.storycanvas/export-snapshots/v1', parent), { recursive: true, force: true });
    }
  }
}