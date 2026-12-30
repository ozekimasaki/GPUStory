import test from 'node:test';
import assert from 'node:assert/strict';
import { requireResult, passed } from '../lib/ego-result.mjs';

test('verification requires an explicit boolean result', () => {
  for (const value of [undefined, null, {}, { ok: 1 }, { ok: 'true' }]) {
    assert.throws(() => requireResult(value));
  }
  assert.equal(requireResult({ ok: true }), true);
  assert.equal(requireResult({ ok: false }), false);
});

test('runner requires successful exit and a valid final success marker', () => {
  for (const output of ['', 'EGO_RESULT {}', 'EGO_RESULT {"ok":1}', 'EGO_RESULT {"ok":false}', 'EGO_RESULT broken']) {
    assert.equal(passed(output, 0), false);
  }
  assert.equal(passed('EGO_RESULT {"ok":true}', 1), false);
  assert.equal(passed('EGO_RESULT {"ok":true}', null), false);
  assert.equal(passed('EGO_RESULT {"ok":true}\nEGO_RESULT {}', 0), false);
  assert.equal(passed('log\nEGO_RESULT {"ok":true}\n', 0), true);
});
