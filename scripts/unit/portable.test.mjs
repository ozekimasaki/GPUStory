import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeStory, composeStories } from '../../src/stories/portable.ts';

const meta = {
  id: 'demo/portable',
  title: 'Demo/Portable',
  component: () => null,
  tags: ['demo'],
  height: 120,
  widths: [375, 768],
  themes: ['light', 'dark'],
  args: { variant: 'meta', count: 1 },
  parameters: { layout: 'centered', demo: { a: 1 } },
  variants: [
    { id: 'one', label: 'One', props: { variant: 'one', count: 2 }, parameters: { demo: { b: 2 } } },
    { id: 'two', label: 'Two', props: { variant: 'two' } },
  ],
};

const preview = {
  args: { variant: 'preview' },
  initialGlobals: { accent: 'teal' },
  decorators: [() => null],
};

test('composeStory resolves args/globals/context like the matrix', () => {
  const story = composeStory(meta, meta.variants[0], {
    preview,
    args: { count: 9 },
    globals: { accent: 'indigo' },
    theme: 'dark',
    width: 768,
  });
  assert.equal(story.id, 'demo-portable--one');
  assert.equal(story.context.id, 'demo-portable--one');
  assert.equal(story.args.variant, 'one');
  assert.equal(story.args.count, 9);
  assert.deepEqual(story.parameters, { layout: 'centered', demo: { a: 1, b: 2 } });
  assert.equal(story.globals.theme, 'dark');
  assert.equal(story.globals.width, 768);
  assert.equal(story.globals.locale, 'ja');
  const rendered = story.render();
  assert.equal(typeof rendered, 'object');
  assert.equal(typeof story.render, 'function');
});

test('composeStories keys by story id and variant id', () => {
  const composed = composeStories([meta], { preview });
  assert.deepEqual(Object.keys(composed), ['demo/portable']);
  assert.deepEqual(Object.keys(composed['demo/portable']), ['one', 'two']);
  assert.equal(composed['demo/portable'].two.args.variant, 'two');
  assert.equal(composed['demo/portable'].two.globals.theme, 'light');
});