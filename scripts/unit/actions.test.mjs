import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearActionLog,
  createSpy,
  getActionLog,
  instrumentAction,
  wrapActions,
} from '../../src/stories/actions.ts';

test('createSpy: 呼び出しを記録し、実装の戻り値を返す', () => {
  const spy = createSpy((a) => Number(a) * 2);
  assert.equal(spy(3), 6);
  assert.equal(spy('x'), NaN);
  assert.equal(spy.mock.calls.length, 2);
  assert.equal(spy.getCallCount(), 2);
  spy.mockClear();
  assert.equal(spy.mock.calls.length, 0);
});

test('wrapActions: argTypes.action は spy を生成して記録する', () => {
  clearActionLog();
  const args = wrapActions({}, { onClick: { action: 'clicked' } }, {}, 'unit/a');
  assert.equal(typeof args.onClick, 'function');
  args.onClick('x', 1);
  const log = getActionLog();
  assert.equal(log.length, 1);
  assert.equal(log[0].name, 'clicked');
  assert.deepEqual(log[0].args, ['x', 1]);
  assert.equal(log[0].storyKey, 'unit/a');
});

test('wrapActions: argTypesRegex は一致する引数だけ包む', () => {
  clearActionLog();
  const args = wrapActions(
    { onPing: undefined, label: 'x' },
    {},
    { actions: { argTypesRegex: '^on[A-Z].*' } },
    'unit/b',
  );
  assert.equal(typeof args.onPing, 'function');
  assert.equal(args.label, 'x');
  args.onPing('pong');
  assert.equal(getActionLog().length, 1, 'regex の action spy は 1 回の呼び出しで 1 件だけ記録する');
  assert.equal(getActionLog()[0].name, 'onPing');
});

test('wrapActions: 既存の関数は失わず、呼び出しを記録する', () => {
  clearActionLog();
  let calls = 0;
  const args = wrapActions(
    { onSave: () => { calls += 1; return 'ok'; } },
    { onSave: { action: 'saved' } },
    {},
    'unit/c',
  );
  assert.equal(args.onSave(), 'ok');
  assert.equal(calls, 1);
  assert.equal(getActionLog()[0].name, 'saved');
});

test('wrapActions: parameters.actions.disable は何もしない', () => {
  const original = { onClick: undefined };
  const args = wrapActions(original, { onClick: { action: 'clicked' } }, { actions: { disable: true } }, 'unit/d');
  assert.equal(args.onClick, undefined);
});

test('instrumentAction: fn() spy の mock を委譲し、二重包装しない', () => {
  clearActionLog();
  const spy = createSpy(() => 7);
  const wrapped = instrumentAction('ping', 'unit/e', spy);
  assert.equal(wrapped(1), 7);
  assert.equal(spy.mock.calls.length, 1);
  assert.equal(wrapped.mock.calls.length, 1);
  assert.equal(getActionLog()[0].name, 'ping');

  const again = wrapActions({ onX: wrapped }, {}, { actions: { argTypesRegex: 'onX' } }, 'unit/e');
  assert.equal(again.onX, wrapped);
});
