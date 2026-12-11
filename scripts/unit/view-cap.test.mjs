import test from 'node:test';
import assert from 'node:assert/strict';
import { capView, MAX_TEXT, MAX_VIEW_NODES } from '../../src/agent/viewCap.ts';

const node = (id, children) => ({
  id: `e${id}`,
  tag: 'div',
  text: `text ${id}`,
  rect: { x: 0, y: 0, width: 10, height: 10 },
  ...(children ? { children } : {}),
});

test('capView keeps a small tree and reports no truncation', () => {
  const r = capView([node(1, [node(2), node(3)])]);
  assert.equal(r.truncated, false);
  assert.equal(r.nodeCount, 3);
  assert.equal(r.view[0].children.length, 2);
});

test('capView limits total nodes and marks truncation', () => {
  const tree = Array.from({ length: 2500 }, (_, i) => node(i));
  const r = capView(tree);
  assert.equal(r.truncated, true);
  assert.equal(r.nodeCount, MAX_VIEW_NODES);
  assert.equal(r.view.length, MAX_VIEW_NODES);
});

test('capView truncates long text and reports the total node count', () => {
  const long = { ...node(1), text: 'x'.repeat(500) };
  const r = capView([long]);
  assert.equal(r.nodeCount, 1);
  assert.equal(r.view[0].text.length, MAX_TEXT + 1);
});

test('capView drops to shallow nodes when serialized output is too large', () => {
  const wide = Array.from({ length: 1900 }, (_, i) => ({
    ...node(i),
    name: 'n'.repeat(300),
    text: 't'.repeat(120),
  }));
  const r = capView(wide);
  assert.equal(r.truncated, true);
  assert.ok(r.view.length <= 500);
  assert.ok(JSON.stringify(r.view).length <= 512 * 1024);
});