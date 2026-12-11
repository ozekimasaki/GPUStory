import test from 'node:test';
import assert from 'node:assert/strict';
import { deepMerge, globalDefaults, mergeParameters, resolveGlobals } from '../../src/stories/parameters.ts';
import { resolveArgs } from '../../src/stories/argTypes.ts';
import { buildStoryIndex, findIndexEntry, indexIdFor } from '../../src/stories/storyIndex.ts';
import {
  buildArgsParam,
  buildGlobalsParam,
  parseArgsParam,
  parseGlobalsParam,
  resolveStoryPath,
  storyPath,
} from '../../src/stories/urlState.ts';
import { mergePreviewAnnotations, normalizePreview } from '../../src/stories/previewAnnotations.ts';

const metaOf = (id, title, tags, variantIds) => ({
  id,
  title,
  component: () => null,
  tags,
  height: 10,
  variants: variantIds.map((vid) => ({ id: vid, label: vid, props: {} })),
});

test('parameters deep merge replaces arrays and functions but merges plain objects', () => {
  const fnA = () => 1;
  const fnB = () => 2;
  const merged = deepMerge(
    { a: { b: 1, list: [1, 2], fn: fnA }, keep: true },
    { a: { b: 2, list: [3], c: { d: 4 } }, fn: fnB },
  );
  assert.equal(merged.a.b, 2);
  assert.deepEqual(merged.a.list, [3]);
  assert.equal(merged.a.fn, fnA);
  assert.equal(merged.fn, fnB);
  assert.equal(merged.a.c.d, 4);
  assert.equal(merged.keep, true);
  assert.deepEqual(mergeParameters({ storycanvas: { height: 10 } }, { storycanvas: { width: 20 } }), {
    storycanvas: { height: 10, width: 20 },
  });
});

test('args precedence follows argType default < preview < meta < variant < runtime', () => {
  const args = resolveArgs(
    { a: { defaultValue: 'argtype' }, b: { defaultValue: 'argtype' } },
    { a: 'preview', c: 'preview' },
    { a: 'meta', b: 'meta', d: 'meta' },
    { a: 'variant', e: 'variant' },
    { a: 'runtime', f: 'runtime' },
  );
  assert.deepEqual(args, {
    a: 'runtime',
    b: 'meta',
    c: 'preview',
    d: 'meta',
    e: 'variant',
    f: 'runtime',
  });
});

test('globals use globalTypes defaults then annotation order', () => {
  const globalTypes = {
    accent: { defaultValue: 'indigo', toolbar: { items: [{ value: 'indigo' }, { value: 'teal' }] } },
    zone: { toolbar: { items: [{ value: 'left' }, { value: 'right' }] } },
  };
  assert.deepEqual(globalDefaults(globalTypes), { accent: 'indigo', zone: 'left' });
  assert.deepEqual(resolveGlobals(globalTypes, { accent: 'preview' }, { accent: 'runtime' }, { zone: 'meta' }), {
    accent: 'runtime',
    zone: 'meta',
  });
});

test('args URL grammar handles quoting, special values, arrays and rejects prototype keys', () => {
  const parsed = parseArgsParam(
    "children:'Hello; world';count:3;ok:true;gone:!undefined;none:!null;nan:!NaN;nested:{\"a\":1};list[0]:'x';list[1]:2",
  );
  assert.ok(parsed);
  assert.equal(parsed.children, 'Hello; world');
  assert.equal(parsed.count, 3);
  assert.equal(parsed.ok, true);
  assert.ok('gone' in parsed);
  assert.equal(parsed.gone, undefined);
  assert.equal(parsed.none, null);
  assert.ok(Number.isNaN(parsed.nan));
  assert.deepEqual(parsed.nested, { a: 1 });
  assert.deepEqual(parsed.list, ['x', 2]);

  const safe = parseArgsParam('__proto__:1;constructor:2;prototype:3;ok:1');
  assert.deepEqual(safe, { ok: 1 });
  assert.equal({}.polluted, undefined);
});

test('args URL serialization skips functions and React elements and roundtrips strings', () => {
  const param = buildArgsParam({
    text: 'a;b:c',
    n: 2,
    missing: undefined,
    fn: () => 1,
    element: { $$typeof: Symbol.for('react.element') },
  });
  const parsed = parseArgsParam(param);
  assert.equal(parsed.text, 'a;b:c');
  assert.equal(parsed.n, 2);
  assert.ok('missing' in parsed);
  assert.equal(parsed.missing, undefined);
  assert.ok(!('fn' in parsed));
  assert.ok(!('element' in parsed));

  assert.equal(buildGlobalsParam({ theme: 'dark', accent: 'teal' }), 'accent:"teal"');
  assert.deepEqual(parseGlobalsParam('accent:teal'), { accent: 'teal' });

  // Date は UTC 変換で日付がずれないようローカルの YYYY-MM-DD で往復する。
  const due = new Date(2026, 0, 15);
  assert.equal(buildArgsParam({ due }), 'due:"2026-01-15"');
  assert.equal(parseArgsParam(buildArgsParam({ due })).due, '2026-01-15');
});

test('story index builds stable ids, collisions and path resolution', () => {
  const index = buildStoryIndex([
    metaOf('a/one', 'A/B One', ['x'], ['Alpha', 'Beta']),
    metaOf('a/two', 'A/B One', ['y'], ['Alpha']),
  ]);
  assert.equal(indexIdFor('A/B One', 'Alpha'), 'a-b-one--alpha');
  assert.equal(index[0].id, 'a-b-one--alpha');
  assert.equal(index[1].id, 'a-b-one--beta');
  assert.equal(index[2].id, 'a-b-one--alpha-2');
  assert.deepEqual(index[0].tags, ['x']);
  assert.equal(storyPath(index[0]), '/story/a-b-one--alpha');
  assert.equal(resolveStoryPath(index, '/story/a-b-one--beta')?.storyId, 'a/one');
  assert.equal(resolveStoryPath(index, 'story/a/one/Alpha')?.variantId, 'Alpha');
  assert.equal(resolveStoryPath(index, 'a/one--Beta')?.id, 'a-b-one--beta');
  assert.equal(resolveStoryPath(index, '/story/missing--x'), null);
  assert.equal(findIndexEntry(index, 'a/two', 'Alpha')?.id, 'a-b-one--alpha-2');
});

test('preview annotations normalize globalTypes and merge decorators/parameters', () => {
  const a = normalizePreview({
    parameters: { p: { a: 1 } },
    initialGlobals: { accent: 'teal' },
    globalTypes: { accent: { defaultValue: 'indigo' } },
    decorators: [() => null],
  });
  const b = normalizePreview({
    parameters: { p: { b: 2 } },
    initialGlobals: { zone: 'left' },
    globalTypes: { zone: { defaultValue: 'right' } },
    decorators: [() => null, 3],
  });
  const merged = mergePreviewAnnotations(a, b);
  assert.deepEqual(merged.parameters, { p: { a: 1, b: 2 } });
  assert.deepEqual(merged.initialGlobals, { accent: 'teal', zone: 'left' });
  assert.deepEqual(Object.keys(merged.globalTypes ?? {}), ['accent', 'zone']);
  assert.equal(merged.decorators?.length, 2);
});
