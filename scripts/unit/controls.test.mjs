import test from 'node:test';
import assert from 'node:assert/strict';
import {
  argLabel,
  controlToArg,
  controlVisible,
  isoDate,
  optionIndex,
  resolveControl,
  visibleControlKeys,
} from '../../src/stories/controls.ts';

test('resolveControl: 明示 control が値の型より優先される', () => {
  assert.equal(resolveControl({ control: 'range' }, 5).kind, 'range');
  assert.equal(resolveControl({ control: false }, true).kind, null);
  assert.equal(resolveControl({ control: 'unknown-kind' }, true).kind, 'boolean');
});

test('resolveControl: options と値の型から種別を推定する', () => {
  assert.equal(resolveControl({ options: ['a', 'b'] }, 'a').kind, 'select');
  assert.equal(resolveControl({ type: 'enum', options: ['x'] }, 'x').kind, 'select');
  assert.equal(resolveControl(undefined, true).kind, 'boolean');
  assert.equal(resolveControl(undefined, 2).kind, 'number');
  assert.equal(resolveControl(undefined, 'x').kind, 'text');
  assert.equal(resolveControl(undefined, { a: 1 }).kind, 'object');
  assert.equal(resolveControl(undefined, [1]).kind, 'object');
  assert.equal(resolveControl(undefined, new Date()).kind, 'date');
  assert.equal(resolveControl(undefined, () => 1).kind, null);
  assert.equal(resolveControl(undefined, undefined).kind, null);
});

test('resolveControl: control オブジェクトの min/max/step を保持する', () => {
  const control = resolveControl({ control: { type: 'number', min: 1, max: 9, step: 2 } }, 3);
  assert.equal(control.kind, 'number');
  assert.equal(control.min, 1);
  assert.equal(control.max, 9);
  assert.equal(control.step, 2);
});

test('controlVisible: if の truthy / eq / neq / exists を評価する', () => {
  const args = { advanced: true, mode: 'a', empty: undefined };
  assert.equal(controlVisible({ if: { arg: 'advanced', truthy: true } }, args, {}), true);
  assert.equal(controlVisible({ if: { arg: 'advanced', truthy: false } }, args, {}), false);
  assert.equal(controlVisible({ if: { arg: 'mode', eq: 'a' } }, args, {}), true);
  assert.equal(controlVisible({ if: { arg: 'mode', neq: 'a' } }, args, {}), false);
  assert.equal(controlVisible({ if: { arg: 'empty', exists: false } }, args, {}), true);
  assert.equal(controlVisible({ if: { global: 'theme', eq: 'dark' } }, args, { theme: 'dark' }), true);
  assert.equal(controlVisible(undefined, args, {}), true);
});

test('controlToArg: mapping を適用し、壊れた入力は undefined にする', () => {
  const control = resolveControl(
    { control: 'select', options: ['one', 'two'], mapping: { one: '1st', two: '2nd' } },
    '1st',
  );
  assert.equal(controlToArg(control, 0), '1st');
  assert.equal(controlToArg(control, 1), '2nd');
  assert.equal(controlToArg(control, 9), undefined);

  const multi = resolveControl({ control: 'inline-check', options: ['a', 'b'] }, []);
  assert.deepEqual(controlToArg(multi, [0, 1]), ['a', 'b']);

  const number = resolveControl({ control: 'number' }, 0);
  assert.equal(controlToArg(number, '4'), 4);
  assert.equal(controlToArg(number, 'abc'), undefined);

  const object = resolveControl({ control: 'object' }, {});
  assert.deepEqual(controlToArg(object, '{"a":1}'), { a: 1 });
  assert.equal(controlToArg(object, '{bad'), undefined);

  const date = resolveControl({ control: 'date' }, new Date());
  const picked = controlToArg(date, '2026-01-15');
  assert.ok(picked instanceof Date);
  assert.equal(picked.getFullYear(), 2026);
  assert.equal(picked.getMonth(), 0);
  assert.equal(picked.getDate(), 15);
  assert.equal(isoDate(picked), '2026-01-15');
  assert.equal(isoDate(new Date(2026, 11, 31)), '2026-12-31');
  assert.equal(isoDate('2026-01-15'), '');
  assert.equal(controlToArg(date, 'nope'), undefined);
});

test('optionIndex: mapping 済みの値から選択位置を引ける', () => {
  assert.equal(optionIndex(['a', 'b'], 'b'), 1);
  assert.equal(optionIndex([1, 2], '2'), 1);
  assert.equal(optionIndex(['a'], 'z'), -1);
});

test('argLabel: name 優先、無ければ startCase', () => {
  assert.equal(argLabel('onClick', { name: 'クリック' }), 'クリック');
  assert.equal(argLabel('onClick', undefined), 'On Click');
  assert.equal(argLabel('user_name', undefined), 'User Name');
});

test('visibleControlKeys: table.disable・条件非表示・control 無しを除く', () => {
  const argTypes = {
    enabled: { control: 'boolean' },
    hidden: { control: 'text', table: { disable: true } },
    advancedNote: { control: 'text', if: { arg: 'advanced', truthy: true } },
    callback: { description: 'no control' },
  };
  const keys = visibleControlKeys(argTypes, { enabled: true, advanced: false, hidden: 'x' }, {});
  assert.deepEqual(keys, ['enabled']);
});
