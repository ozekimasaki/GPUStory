import test from 'node:test';
import assert from 'node:assert/strict';
import {
  backgroundOptions,
  readBackground,
  readViewport,
  VIEWPORT_PRESETS,
} from '../../src/shell/toolbarGlobals.ts';

test('readViewport defaults to responsive when the global is absent', () => {
  assert.deepEqual(readViewport({}), { value: 'responsive', isRotated: false });
  assert.deepEqual(readViewport({ viewport: 'desktop' }), { value: 'responsive', isRotated: false });
});

test('readViewport resolves presets and swaps dimensions when rotated', () => {
  assert.deepEqual(readViewport({ viewport: { value: 'mobile' } }), {
    value: 'mobile',
    isRotated: false,
    width: 375,
    height: 667,
  });
  assert.deepEqual(readViewport({ viewport: { value: 'tablet', isRotated: true } }), {
    value: 'tablet',
    isRotated: true,
    width: 1024,
    height: 768,
  });
  assert.deepEqual(readViewport({ viewport: { value: 'unknown' } }), {
    value: 'unknown',
    isRotated: false,
  });
});

test('readViewport keeps custom presets and rejects rotation without dimensions', () => {
  const presets = [...VIEWPORT_PRESETS, { value: 'narrow', title: 'Narrow', width: 320, height: 480 }];
  assert.deepEqual(readViewport({ viewport: { value: 'narrow' } }, presets), {
    value: 'narrow',
    isRotated: false,
    width: 320,
    height: 480,
  });
  assert.deepEqual(readViewport({ viewport: { value: 'responsive', isRotated: true } }), {
    value: 'responsive',
    isRotated: true,
  });
});

test('readBackground is null until the global exists, then normalizes', () => {
  assert.equal(readBackground({}), null);
  assert.deepEqual(readBackground({ backgrounds: { value: '#000', grid: true } }), {
    value: '#000',
    grid: true,
  });
  assert.deepEqual(readBackground({ backgrounds: 'light' }), { value: 'transparent', grid: false });
});

test('backgroundOptions merges built-ins with valid parameter values only', () => {
  const options = backgroundOptions({
    backgrounds: {
      values: [
        { name: 'Brand', value: '#123456' },
        { name: 'Light', value: '#ffffff' },
        { name: 'broken' },
        'ignored',
      ],
    },
  });
  assert.deepEqual(
    options.map((option) => option.value),
    ['default', '#ffffff', '#1a1a1a', 'transparent', '#123456'],
  );
  assert.equal(backgroundOptions(undefined).length, 4);
  assert.equal(backgroundOptions({ backgrounds: { values: 'nope' } }).length, 4);
});
