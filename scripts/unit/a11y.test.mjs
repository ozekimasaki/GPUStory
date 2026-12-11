import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toReport } from '../../src/a11y/axe.ts';
import {
  clearA11y,
  getA11yState,
  setA11yReport,
  setA11yStatus,
  subscribeA11y,
} from '../../src/a11y/store.ts';

function fakeResults() {
  return {
    testEngine: { version: '4.14.1' },
    passes: [{ id: 'pass-1' }, { id: 'pass-2' }],
    incomplete: [{ id: 'inc-1' }],
    violations: [
      {
        id: 'image-alt',
        impact: 'critical',
        help: 'Images must have alternate text',
        description: 'Ensures <img> elements have alternate text',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt',
        nodes: [
          {
            target: ['img'],
            html: '<img src="a.svg">',
            failureSummary: 'Fix any of the following: Element does not have an alt attribute',
          },
        ],
      },
    ],
  };
}

test('toReport は violations と nodes を安定した形へ写す', () => {
  const report = toReport('demo/a11y', fakeResults());
  assert.equal(report.storyId, 'demo/a11y');
  assert.equal(report.engine, 'axe-core 4.14.1');
  assert.equal(report.tests, 4);
  assert.equal(report.passes, 2);
  assert.equal(report.incomplete, 1);
  assert.equal(report.violations.length, 1);
  assert.equal(report.violations[0].id, 'image-alt');
  assert.deepEqual(report.violations[0].nodes[0].target, ['img']);
  assert.ok(report.violations[0].nodes[0].failureSummary.includes('alt'));
});

test('store は status/report を更新し、clear で消える', () => {
  const seen = [];
  const off = subscribeA11y(() => seen.push(1));
  setA11yStatus('demo/x', 'running');
  assert.equal(getA11yState().statuses['demo/x'], 'running');
  setA11yReport('demo/x', toReport('demo/x', fakeResults()));
  assert.equal(getA11yState().statuses['demo/x'], 'done');
  assert.equal(getA11yState().reports['demo/x'].violations.length, 1);
  clearA11y('demo/x');
  assert.equal(getA11yState().reports['demo/x'], undefined);
  assert.equal(getA11yState().statuses['demo/x'], undefined);
  off();
  assert.ok(seen.length >= 3);
});