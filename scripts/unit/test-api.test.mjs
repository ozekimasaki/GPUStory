import test from 'node:test';
import assert from 'node:assert/strict';
import { expect, fn, spyOn, step, waitFor } from '../../src/stories/testApi.ts';

test('expect: 基本 matcher と not', () => {
  expect(2).toBe(2);
  expect({ a: [1, 2] }).toEqual({ a: [1, 2] });
  expect({ a: 1, b: 2 }).toMatchObject({ a: 1 });
  expect('abc').toContain('b');
  expect([1, 2]).toContainEqual(2);
  expect('abc').toHaveLength(3);
  expect('abc').toMatch(/b/);
  expect(3).toBeGreaterThan(2);
  expect(2).toBeLessThanOrEqual(2);
  expect({ a: { b: 1 } }).toHaveProperty('a.b', 1);
  expect(() => {
    throw new Error('kaboom');
  }).toThrow('kaboom');
  expect(2).not.toBe(3);
  assert.throws(() => expect(1).toBe(2));
});

test('expect: asymmetric matcher', () => {
  expect({ a: 1, b: 2 }).toEqual(expect.objectContaining({ a: 1 }));
  expect(['x', 'y']).toEqual(expect.arrayContaining(['y']));
  expect('storybook').toEqual(expect.stringContaining('book'));
  expect(42).toEqual(expect.any(Number));
  expect(42).toEqual(expect.anything());
  expect(null).not.toEqual(expect.anything());
  expect(undefined).not.toEqual(expect.anything());
});

test('expect: spy の呼び出し matcher', () => {
  const spy = fn((x) => Number(x) * 2);
  spy(2);
  spy(3, 'x');
  expect(spy).toHaveBeenCalled();
  expect(spy).toHaveBeenCalledTimes(2);
  expect(spy).toHaveBeenCalledWith(2);
  expect(spy).toHaveBeenLastCalledWith(3, 'x');
  spy.mockClear();
  expect(spy).not.toHaveBeenCalled();
});

test('expect: Promise matcher', async () => {
  await expect(Promise.resolve({ ok: true })).resolvesTo({ ok: true });
  await expect(Promise.reject(new Error('nope'))).rejectsWith('nope');
});

test('step: lifecycle 未接続なら body をそのまま実行する', async () => {
  assert.equal(await step('plain', () => 5), 5);
});

test('spyOn: 実装を保ったまま呼び出しを記録する', () => {
  const target = {
    add(a, b) {
      return a + b;
    },
  };
  const spy = spyOn(target, 'add');
  assert.equal(target.add(2, 3), 5);
  expect(spy).toHaveBeenCalledWith(2, 3);
});

test('waitFor: 条件が成立するまで待ち、timeout で reject する', async () => {
  let ready = false;
  setTimeout(() => {
    ready = true;
  }, 20);
  assert.equal(
    await waitFor(
      () => {
        if (!ready) throw new Error('not yet');
        return 'ok';
      },
      { timeout: 500 },
    ),
    'ok',
  );
  await assert.rejects(
    waitFor(
      () => {
        throw new Error('never');
      },
      { timeout: 50 },
    ),
    /never/,
  );
});
