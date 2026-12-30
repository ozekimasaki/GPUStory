import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  SNAPSHOT_LIMITS,
  SNAPSHOT_SCHEMA,
  buildSnapshotExportModel,
  fingerprintOf,
  normalizeRecord,
  normalizeTree,
  snapshotBytes,
  snapshotKey,
  validateRecord,
} from '../../src/export/snapshot.ts';
import { prepareUpload, purgeSnapshots, saveSnapshots, validSnapshots } from '../../vite/export-snapshots.ts';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defaultWorkspaceState } from '../../vite/flags.ts';
import { CAPTURE_PROPS } from '../../src/export/captureProps.ts';

const env = {
  uaMajor: '140',
  viewport: { width: 1600, height: 900, dpr: 1 },
};

const axes = { theme: 'light', width: 360, locale: 'default' };

function storyMeta(overrides = {}) {
  return {
    title: 'Snapshot card',
    componentName: 'SnapshotCard',
    tags: ['verify'],
    height: 180,
    props: [],
    axes: { themes: ['light'], widths: [360], locales: ['default'] },
    notes: ['live'],
    capturedAt: '2026-12-10T00:00:00.000Z',
    source: 'src/stories/verify.story.tsx',
    ...overrides,
  };
}

function record(overrides = {}) {
  return normalizeRecord({
    schema: SNAPSHOT_SCHEMA,
    storyId: 'verify-snapshot',
    fingerprint: '0'.repeat(64),
    capturedAt: '2026-12-10T00:00:00.000Z',
    sourcePath: 'src/stories/verify.story.tsx',
    variantIndex: 0,
    axes,
    environment: env,
    variant: {
      id: 'default',
      label: 'Default',
      args: { label: 'Hello' },
      tags: [],
      axes,
      tree: { tag: 'div', attrs: {}, styles: { color: 'rgb(24, 24, 27)' }, children: [] },
    },
    story: storyMeta(),
    ...overrides,
  });
}

function fingerprint(overrides = {}) {
  return fingerprintOf({
    schema: SNAPSHOT_SCHEMA,
    storyId: 'verify-snapshot',
    sourceHash: 'source',
    cssHash: 'css',
    glisseVersion: '1.0.2',
    capturePropsHash: 'props',
    environment: env,
    axes,
    ...overrides,
  });
}

function state() {
  return { ...defaultWorkspaceState(), root: os.tmpdir(), flags: { ...defaultWorkspaceState().flags, write: false } };
}

test('fingerprint is stable and changes for source, css, schema, UA, viewport and axes', () => {
  const base = fingerprint();
  assert.equal(base, fingerprint());
  assert.equal(base.length, 64);
  const variants = [
    fingerprint({ sourceHash: 'source2' }),
    fingerprint({ cssHash: 'css2' }),
    fingerprint({ schema: 2 }),
    fingerprint({ glisseVersion: '1.0.3' }),
    fingerprint({ environment: { ...env, uaMajor: '141' } }),
    fingerprint({ environment: { ...env, viewport: { width: 390, height: 844, dpr: 3 } } }),
    fingerprint({ axes: { theme: 'dark', width: 360, locale: 'default' } }),
  ];
  for (const value of variants) assert.notEqual(value, base);
});

test('validateRecord rejects a changed source and accepts the original fingerprint', () => {
  const item = record();
  assert.ok(item);
  item.fingerprint = fingerprint();
  const expected = {
    sourceHash: 'source',
    cssHash: 'css',
    glisseVersion: '1.0.2',
    capturePropsHash: 'props',
  };
  assert.equal(validateRecord(item, expected).valid, true);
  assert.equal(validateRecord(item, { ...expected, sourceHash: 'changed' }).valid, false);
  assert.equal(validateRecord(item, { ...expected, cssHash: 'changed' }).valid, false);
});

test('normalizeRecord computes the key from axes and rejects broken payloads', () => {
  const item = record();
  assert.ok(item);
  assert.equal(item.key, snapshotKey(axes, 'default'));
  assert.equal(normalizeRecord({ ...item, schema: 99 }), null);
  assert.equal(normalizeRecord({ ...item, fingerprint: 'xyz' }), null);
  assert.equal(normalizeRecord({ ...item, storyId: '../escape' }), null);
});

test('normalizeTree rejects depth and node overruns instead of truncating', () => {
  let deep = { tag: 'div', attrs: {}, styles: {}, children: [] };
  for (let i = 0; i < SNAPSHOT_LIMITS.maxDepth + 2; i++) {
    deep = { tag: 'div', attrs: {}, styles: {}, children: [deep] };
  }
  assert.equal(normalizeTree(deep), null);
  assert.equal(normalizeTree({ tag: 'script>alert(1)</script', attrs: {}, styles: {}, children: [] }), null);
  const ok = normalizeTree({ tag: 'div', attrs: { id: 'a' }, styles: { color: 'red' }, children: [] });
  assert.equal(ok?.nodes, 1);
});

test('consumer snapshots fingerprint runtime CSS and glisse separately from project CSS', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sc-snapshot-consumer-')));
  try {
    await fs.mkdir(path.join(root, 'src/styles'), { recursive: true });
    const source = 'export default {};';
    const css = 'body { color: red; }';
    await fs.writeFile(path.join(root, 'src/custom.story.tsx'), source);
    await fs.writeFile(path.join(root, 'src/styles/app.css'), css);
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ dependencies: { glisse: '99.0.0' } }));
    const ws = { ...state(), root };
    const item = record({ sourcePath: 'src/custom.story.tsx' });
    const result = await prepareUpload(ws, {
      schema: SNAPSHOT_SCHEMA, storyId: item.storyId, capturedAt: item.capturedAt,
      sourcePath: item.sourcePath, environment: item.environment, story: item.story,
      variants: [{ variantIndex: 0, variant: item.variant }],
    });
    assert.equal(result.ok, true);
    const sha = value => createHash('sha256').update(value).digest('hex');
    const runtime = fileURLToPath(new URL('../../', import.meta.url));
    const runtimeCss = await fs.readFile(path.join(runtime, 'src/styles/app.css'));
    const pkg = JSON.parse(await fs.readFile(path.join(runtime, 'package.json'), 'utf8'));
    const expected = fingerprintOf({ schema: SNAPSHOT_SCHEMA, storyId: item.storyId,
      sourceHash: sha(source), cssHash: sha(JSON.stringify([sha(runtimeCss), sha(css)])),
      glisseVersion: pkg.dependencies.glisse, capturePropsHash: sha(JSON.stringify(CAPTURE_PROPS)),
      environment: item.environment, axes: item.axes,
    });
    assert.equal(result.records[0].fingerprint, expected);
    assert.equal((await saveSnapshots(ws, item.storyId, result.records)).ok, true);
    assert.equal((await validSnapshots(ws, item.storyId)).records.length, 1);
    await fs.writeFile(path.join(root, 'src/styles/app.css'), 'body { color: blue; }');
    assert.equal((await validSnapshots(ws, item.storyId)).records.length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('saveSnapshots rejects oversized variants and keeps the existing snapshot', async () => {
  const ws = state();
  const small = record();
  assert.ok(small);
  const first = await saveSnapshots(ws, small.storyId, [small]);
  assert.equal(first.ok, true);

  const big = record({
    variant: {
      id: 'huge',
      label: 'Huge',
      args: {},
      tags: [],
      axes,
      tree: {
        tag: 'div',
        attrs: { 'data-a': 'x'.repeat(190_000), 'data-b': 'y'.repeat(190_000) },
        styles: {},
        children: [],
      },
    },
  });
  assert.ok(big);
  assert.ok(snapshotBytes(big) > SNAPSHOT_LIMITS.variantBytes);
  const rejected = await saveSnapshots(ws, big.storyId, [big]);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, 'variant-size');
  const bucket = ws.snapshots.byStory.get(big.storyId);
  assert.deepEqual([...bucket.keys()], [small.key]);
});

test('saveSnapshots enforces the per-story cap without partial writes', async () => {
  const ws = state();
  const items = [];
  for (let i = 0; i < 9; i++) {
    const item = record({
      variantIndex: i,
      variant: {
        id: `v${i}`,
        label: `V${i}`,
        args: {},
        tags: [],
        axes,
        tree: {
          tag: 'div',
          attrs: { 'data-a': 'x'.repeat(120_000), 'data-b': 'y'.repeat(120_000) },
          styles: {},
          children: [],
        },
      },
    });
    assert.ok(item);
    items.push(item);
  }
  const storyBytes = items.reduce((sum, item) => sum + snapshotBytes(item), 0);
  assert.ok(storyBytes > SNAPSHOT_LIMITS.storyBytes);
  const result = await saveSnapshots(ws, 'verify-snapshot', items);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'story-size');
  assert.equal(ws.snapshots.byStory.get('verify-snapshot')?.size, 0);
});

test('snapshot records rebuild the same model metadata and variant order', () => {
  const item = record();
  assert.ok(item);
  item.fingerprint = fingerprint();
  const model = buildSnapshotExportModel([item]);
  assert.ok(model);
  assert.equal(model.mode, 'static');
  assert.equal(model.storyId, item.storyId);
  assert.deepEqual(model.axes, item.story.axes);
  assert.deepEqual(model.notes, item.story.notes);
  assert.equal(model.variants[0].tree?.styles.color, 'rgb(24, 24, 27)');
});

test('record JSON round-trips without losing the tree', async () => {
  const item = record();
  assert.ok(item);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-snapshot-'));
  try {
    const file = path.join(dir, 'record.json');
    await fs.writeFile(file, JSON.stringify(item));
    const restored = normalizeRecord(JSON.parse(await fs.readFile(file, 'utf8')));
    assert.ok(restored);
    assert.deepEqual(restored.variant.tree, item.variant.tree);
    assert.equal(restored.key, item.key);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test('snapshot saves and purges refuse symlinked private storage', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sc-snapshot-root-')));
  const outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sc-snapshot-outside-')));
  try {
    await fs.mkdir(path.join(root, '.storycanvas'), { recursive: true });
    const snapshots = path.join(root, '.storycanvas', 'export-snapshots');
    await fs.symlink(outside, snapshots, 'dir');
    const item = record();
    const ws = { ...state(), root, flags: { ...state().flags, write: true } };
    await assert.rejects(() => saveSnapshots(ws, item.storyId, [item]), /must not contain a symlink/);
    assert.deepEqual(await fs.readdir(outside), []);

    await fs.unlink(snapshots);
    await fs.mkdir(path.join(snapshots, 'v1'), { recursive: true });
    await fs.symlink(outside, path.join(snapshots, 'v1', item.storyId), 'dir');
    await fs.writeFile(path.join(outside, 'keep.json'), '{}');
    const purgeState = { ...state(), root, flags: { ...state().flags, write: true } };
    await assert.rejects(() => purgeSnapshots(purgeState, item.storyId), /must not contain a symlink/);
    assert.deepEqual(await fs.readdir(outside), ['keep.json']);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});
