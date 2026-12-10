import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadSessionSnapshot,
  parseSessionSnapshot,
  saveSessionSnapshot,
  SESSION_STATE_KEY,
  SESSION_STATE_VERSION,
} from '../../src/canvas/sessionState.ts';

const STORIES = ['gen-a', 'gen-b'];
const PROJECT = 'http://localhost:5174/';
const VIEW = { force: '1', mode: 'dom' };
const valid = {
  v: SESSION_STATE_VERSION,
  project: PROJECT,
  view: VIEW,
  stories: ['gen-b', 'gen-a'],
  query: 'hero',
  tags: ['marketing'],
  selection: ['gen-a/default/light/375/ja'],
  nodeEdits: { 'gen-a/default/light/375/ja': { rect: { x: 1, y: 2, width: 300, height: 200 } } },
};

const memoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    has: (k) => map.has(k),
  };
};

test('valid snapshot is restored with sorted stories', () => {
  const snap = parseSessionSnapshot(JSON.stringify(valid), STORIES, PROJECT, VIEW);
  assert.ok(snap);
  assert.deepEqual(snap.stories, ['gen-a', 'gen-b']);
  assert.equal(snap.query, 'hero');
  assert.deepEqual(snap.tags, ['marketing']);
  assert.deepEqual(snap.selection, valid.selection);
});

test('broken json is discarded and removed', () => {
  const storage = memoryStorage({ [SESSION_STATE_KEY]: '{not json' });
  assert.equal(loadSessionSnapshot(STORIES, VIEW, storage, PROJECT), null);
  assert.equal(storage.has(SESSION_STATE_KEY), false);
});

test('different project is discarded', () => {
  const raw = JSON.stringify({ ...valid, project: 'http://localhost:9999/' });
  assert.equal(parseSessionSnapshot(raw, STORIES, PROJECT, VIEW), null);
});

test('different story set is discarded', () => {
  assert.equal(parseSessionSnapshot(JSON.stringify(valid), ['gen-a'], PROJECT, VIEW), null);
  assert.equal(parseSessionSnapshot(JSON.stringify(valid), [...STORIES, 'gen-c'], PROJECT, VIEW), null);
});

test('version and nodeEdits shape are checked', () => {
  assert.equal(parseSessionSnapshot(JSON.stringify({ ...valid, v: 99 }), STORIES, PROJECT, VIEW), null);
  const bad = { ...valid, nodeEdits: { k: { rect: { x: 1 } } } };
  assert.equal(parseSessionSnapshot(JSON.stringify(bad), STORIES, PROJECT, VIEW), null);
});

test('different view signature is discarded', () => {
  assert.equal(parseSessionSnapshot(JSON.stringify(valid), STORIES, PROJECT, { force: '1', mode: 'gpu' }), null);
  assert.equal(parseSessionSnapshot(JSON.stringify(valid), STORIES, PROJECT, { force: '1' }), null);
  const noView = { ...valid };
  delete noView.view;
  assert.equal(parseSessionSnapshot(JSON.stringify(noView), STORIES, PROJECT, VIEW), null);
});

test('save then load roundtrips through sessionStorage', () => {
  const storage = memoryStorage();
  saveSessionSnapshot(valid, storage);
  const snap = loadSessionSnapshot(STORIES, VIEW, storage, PROJECT);
  assert.ok(snap);
  assert.deepEqual(snap.nodeEdits, valid.nodeEdits);
  assert.deepEqual(snap.view, VIEW);
});
