import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  autodocsEnabled,
  autodocsEntries,
  mergeDocsEntries,
  mdxDocsEntries,
  resolveDocsOf,
} from '../../src/docs/registry.ts';

function meta(overrides = {}) {
  return {
    id: 'csf/demo',
    title: 'Demo/Thing',
    component: () => null,
    tags: ['csf'],
    variants: [],
    height: 100,
    ...overrides,
  };
}

test('autodocsEnabled follows tags and parameters.docs.autodocs', () => {
  assert.equal(autodocsEnabled(meta({ autodocs: true })), true);
  assert.equal(autodocsEnabled(meta({ parameters: { docs: { autodocs: true } } })), true);
  assert.equal(autodocsEnabled(meta()), false);
});

test('autodocsEntries emits one docs entry per enabled meta with stable ids', () => {
  const entries = autodocsEntries([
    meta({ autodocs: true }),
    meta({ id: 'csf/off' }),
    meta({ id: 'csf/demo2', title: 'Demo/Thing', autodocs: true }),
  ]);
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ['demo-thing--docs', 'demo-thing--docs-2'],
  );
  assert.ok(entries.every((entry) => entry.type === 'docs' && entry.variantId === 'docs' && entry.name === 'Docs'));
  assert.ok(entries[0].tags.includes('docs'));
});

test('mdxDocsEntries reads title/of from frontmatter and falls back to the file name', () => {
  const entries = mdxDocsEntries([
    { path: '../docs/a.docs.mdx', source: '', body: '', frontmatter: { title: 'Badge Docs', of: 'CSF/Badge' } },
    { path: '../docs/some-file.docs.mdx', source: '', body: '', frontmatter: {} },
  ]);
  assert.equal(entries[0].id, 'badge-docs--docs');
  assert.equal(entries[0].storyId, 'docs/badge-docs');
  assert.equal(entries[0].of, 'CSF/Badge');
  assert.equal(entries[1].title, 'some file');
  assert.equal(entries[1].name, 'Docs');
});

test('mergeDocsEntries lets MDX override autodocs with the same id', () => {
  const autodocs = autodocsEntries([meta({ autodocs: true })]);
  const mdx = mdxDocsEntries([
    { path: '../docs/x.docs.mdx', source: '', body: '', frontmatter: { title: 'Demo/Thing' } },
  ]);
  const merged = mergeDocsEntries(autodocs, mdx);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].docsKind, 'mdx');
});

test('resolveDocsOf resolves ids, story keys, titles and story ids', () => {
  const index = [
    { id: 'demo-thing--default', title: 'Demo/Thing', storyId: 'csf/demo', variantId: 'Default' },
    { id: 'demo-thing--other', title: 'Demo/Thing', storyId: 'csf/demo', variantId: 'Other' },
  ];
  assert.equal(resolveDocsOf('demo-thing--other', index)?.variantId, 'Other');
  assert.equal(resolveDocsOf('csf/demo/Other', index)?.id, 'demo-thing--other');
  assert.equal(resolveDocsOf('Demo/Thing', index)?.variantId, 'Default');
  assert.equal(resolveDocsOf('csf/demo', index)?.variantId, 'Default');
  assert.equal(resolveDocsOf('missing', index), null);
  assert.equal(resolveDocsOf(undefined, index), null);
});
