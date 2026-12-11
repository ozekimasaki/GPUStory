import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginInteraction,
  cancelInteraction,
  clearInteractions,
  completeInteraction,
  getInteraction,
  getInteractionEntries,
  hasLifecycle,
  runPlayExclusive,
  runStep,
  setInteractionLoaded,
  setInteractionPhase,
  setStepTarget,
} from '../../src/stories/lifecycle.ts';

const KEY = 'csf/demo--loaded/light/375/ja';

function source(over = {}) {
  return {
    key: KEY,
    storyKey: 'csf/demo/loaded',
    storyId: 'csf/demo',
    variantId: 'loaded',
    label: 'Demo · loaded',
    ...over,
  };
}

test('hasLifecycle: loader / play / hooks のいずれかで true', () => {
  assert.equal(hasLifecycle(source()), false);
  assert.equal(hasLifecycle(source({ loaders: [() => 1] })), true);
  assert.equal(hasLifecycle(source({ play: () => {} })), true);
  assert.equal(hasLifecycle(source({ beforeEach: [() => {}] })), true);
  assert.equal(hasLifecycle(source({ afterEach: [() => {}] })), true);
});

test('beginInteraction: run を進め、phase / loaded / complete を記録する', () => {
  clearInteractions();
  const first = beginInteraction(source());
  assert.equal(first.run, 1);
  assert.equal(first.phase, 'loaders');
  assert.equal(first.status, 'running');
  setInteractionPhase(KEY, 'play');
  setInteractionLoaded(KEY, { greeting: 'hi' });
  completeInteraction(KEY);
  const done = getInteraction('csf/demo/loaded')[0];
  assert.equal(done.status, 'done');
  assert.equal(done.phase, 'done');
  assert.deepEqual(done.loaded, { greeting: 'hi' });
  assert.ok(done.endedAt >= done.startedAt);

  const second = beginInteraction(source());
  assert.equal(second.run, 2);
  cancelInteraction(KEY);
  assert.equal(getInteractionEntries()[0].status, 'cancelled');
  clearInteractions();
  assert.equal(getInteractionEntries().length, 0);
});

test('runStep: 入れ子の深さとエラーを step に残す', async () => {
  clearInteractions();
  beginInteraction(source());
  setStepTarget({ cellKey: KEY, depth: 0 });
  try {
    await runStep('outer', async () => {
      await runStep('inner', () => 1);
    });
    await assert.rejects(
      runStep('bad', () => {
        throw new Error('boom');
      }),
      /boom/,
    );
  } finally {
    setStepTarget(null);
  }
  const entry = getInteraction('csf/demo/loaded')[0];
  assert.deepEqual(
    entry.steps.map((step) => [step.name, step.depth, step.status]),
    [
      ['outer', 0, 'done'],
      ['inner', 1, 'done'],
      ['bad', 0, 'error'],
    ],
  );
  assert.match(entry.steps[2].error, /boom/);
  assert.ok(entry.steps.every((step) => step.durationMs !== undefined));
  clearInteractions();
});

test('runStep: stepTarget が無ければ body だけ実行する', async () => {
  assert.equal(await runStep('noop', () => 7), 7);
});

test('runPlayExclusive: play を直列化する', async () => {
  const order = [];
  const first = runPlayExclusive(async () => {
    order.push('a-start');
    await new Promise((resolve) => setTimeout(resolve, 5));
    order.push('a-end');
  });
  const second = runPlayExclusive(async () => {
    order.push('b-start');
    order.push('b-end');
  });
  await Promise.all([first, second]);
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end']);
});
