import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentEntry,
  buildStoryTree,
  entryKey,
  filterStoryIndex,
  filterStoryIndexByTag,
  indexTagList,
  pushRecent,
} from '../../src/stories/nav.ts';

const entries = [
  {
    id: 'forms--input',
    title: 'Forms/Input',
    name: 'Input',
    storyId: 'forms/input',
    variantId: 'Input',
    tags: ['form', 'demo'],
    importPath: './input.stories.tsx',
    type: 'story',
  },
  {
    id: 'forms--button',
    title: 'Forms/Button',
    name: 'Button',
    storyId: 'forms/button',
    variantId: 'Button',
    tags: ['form'],
    importPath: './button.stories.tsx',
    type: 'story',
  },
  {
    id: 'layout--grid',
    title: 'Layout/Grid',
    name: 'Grid',
    storyId: 'layout/grid',
    variantId: 'Grid',
    tags: ['demo'],
    importPath: './grid.stories.tsx',
    type: 'story',
  },
];

test('story tree groups titles by slash and sorts entries', () => {
  const tree = buildStoryTree(entries, 'alpha');
  assert.deepEqual(
    tree.groups.map((g) => g.label),
    ['Forms', 'Layout'],
  );
  const forms = tree.groups[0];
  assert.deepEqual(
    forms.groups.map((g) => g.label),
    ['Button', 'Input'],
  );
  assert.equal(forms.groups[0].entries[0].storyId, 'forms/button');
  const defined = buildStoryTree(entries, 'defined');
  assert.deepEqual(
    defined.groups[0].groups.map((g) => g.label),
    ['Input', 'Button'],
  );
});

test('story filters match title, name, id and tags', () => {
  assert.deepEqual(
    filterStoryIndex(entries, 'grid').map((e) => e.storyId),
    ['layout/grid'],
  );
  assert.deepEqual(
    filterStoryIndex(entries, 'forms').map((e) => e.storyId),
    ['forms/input', 'forms/button'],
  );
  assert.deepEqual(
    filterStoryIndexByTag(entries, 'demo').map((e) => e.storyId),
    ['forms/input', 'layout/grid'],
  );
  assert.deepEqual(indexTagList(entries), ['demo', 'form']);
});

test('adjacent navigation clamps at both ends and recent keeps order', () => {
  assert.equal(entryKey(entries[0]), 'forms/input/Input');
  assert.equal(adjacentEntry(entries, null, 1)?.storyId, 'forms/input');
  assert.equal(adjacentEntry(entries, null, -1)?.storyId, 'layout/grid');
  assert.equal(adjacentEntry(entries, entries[0], 1)?.storyId, 'forms/button');
  assert.equal(adjacentEntry(entries, entries[0], -1), null);
  assert.equal(adjacentEntry(entries, entries[2], 1), null);
  assert.deepEqual(pushRecent(['b', 'a'], 'a'), ['a', 'b']);
  assert.deepEqual(pushRecent(['a'], 'c').slice(0, 2), ['c', 'a']);
});
