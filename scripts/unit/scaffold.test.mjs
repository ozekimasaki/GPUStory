import test from 'node:test';
import assert from 'node:assert/strict';
import { validateComponentSpec, validateStorySpec } from '../../src/scaffold/spec.ts';
import {
  GENERATED_HEADER,
  VARIANT_BEGIN,
  VARIANT_END,
  insertVariantTsx,
  renderComponentTsx,
  renderJsonStory,
  renderStoryTsx,
} from '../../src/scaffold/render.ts';

const story = {
  id: 'gen-hero-card',
  title: 'Hero card',
  tags: ['marketing'],
  height: 220,
  widths: [375, 768],
  markup: {
    tag: 'article',
    attrs: { className: 'hero', 'aria-label': 'Hero' },
    style: { 'padding-top': 16, paddingLeft: 24 },
    children: [
      { tag: 'h1', text: 'Ship it' },
      { tag: 'p', text: 'Generated story' },
      { tag: 'button', attrs: { type: 'button', disabled: true }, text: 'Buy' },
    ],
  },
  variants: [{ id: 'default', label: 'Default' }],
};

test('validateStorySpec accepts a gen- story and normalizes style', () => {
  const spec = validateStorySpec(story);
  assert.equal(spec.id, 'gen-hero-card');
  assert.equal(spec.variants.length, 1);
  assert.deepEqual(spec.markup.style, { paddingTop: 16, paddingLeft: 24 });
});

test('validateStorySpec rejects unsafe ids, tags, attrs and urls', () => {
  assert.throws(() => validateStorySpec({ ...story, id: 'hero-card' }), /gen-/);
  assert.throws(() => validateStorySpec({ ...story, markup: { tag: 'script' } }), /許可されていません/);
  assert.throws(
    () => validateStorySpec({ ...story, markup: { tag: 'div', attrs: { onclick: 'alert(1)' } } }),
    /イベントハンドラ/,
  );
  assert.throws(
    () => validateStorySpec({ ...story, markup: { tag: 'a', attrs: { href: 'javascript:alert(1)' } } }),
    /URL scheme/,
  );
  assert.throws(() => validateStorySpec({ ...story, variants: [] }), /variants/);
});

test('validateStorySpec enforces the node budget', () => {
  const children = Array.from({ length: 320 }, (_, i) => ({ tag: 'span', text: `n${i}` }));
  assert.throws(() => validateStorySpec({ ...story, markup: { tag: 'div', children } }), /ノード数/);
});

test('renderStoryTsx emits header, markers and inline variants', () => {
  const source = renderStoryTsx(validateStorySpec(story));
  assert.ok(source.startsWith(GENERATED_HEADER));
  assert.ok(source.includes(VARIANT_BEGIN) && source.includes(VARIANT_END));
  assert.ok(source.includes('gen-hero-card'));
  assert.ok(source.includes('paddingTop'));
});

test('insertVariantTsx appends before the end marker', () => {
  const base = renderStoryTsx(validateStorySpec(story));
  const next = insertVariantTsx(base, { id: 'compact', markup: { tag: 'p', text: 'compact' } }, 1);
  assert.ok(next.includes('compact'));
  assert.ok(next.indexOf('compact') < next.indexOf(VARIANT_END));
});

test('renderJsonStory round-trips through JSON', () => {
  const spec = validateStorySpec(story);
  assert.deepEqual(JSON.parse(renderJsonStory(spec)), spec);
});

test('validateComponentSpec accepts PascalCase and rejects script/imports outside allowlist', () => {
  const spec = validateComponentSpec({
    name: 'PriceTag',
    props: [{ name: 'amount', type: 'number', default: 0 }],
    markup: { tag: 'span', attrs: { className: 'tag' }, text: '$0' },
  });
  assert.equal(spec.name, 'PriceTag');
  const source = renderComponentTsx(spec);
  assert.ok(source.startsWith(GENERATED_HEADER));
  assert.ok(source.includes('export interface PriceTagProps'));
  assert.throws(() => validateComponentSpec({ name: 'price-tag', markup: { tag: 'span' } }), /PascalCase|名前/);
  assert.throws(
    () => validateComponentSpec({ name: 'Bad', imports: [{ source: 'lodash' }], markup: { tag: 'span' } }),
    /許可されていません/,
  );
});
