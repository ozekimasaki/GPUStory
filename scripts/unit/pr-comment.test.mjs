import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../../src/core/tools.ts';

function makeEnv() {
  const calls = [];
  const env = {
    server: {
      get() { throw new Error('unexpected get'); },
      post() { throw new Error('unexpected post'); },
      patch() { throw new Error('unexpected patch'); },
      del() { throw new Error('unexpected del'); },
      requestPage() { throw new Error('unexpected requestPage'); },
      async run(cmd, args, opts) {
        calls.push({ cmd, args, opts });
        return { code: 0, out: 'https://github.com/owner/repo/pull/123#issuecomment-1', err: '' };
      },
      newId() { return 'test-id'; },
    },
  };
  return { env, calls };
}

test('pr_comment defaults to a draft and does not invoke gh', async () => {
  const { env, calls } = makeEnv();
  const res = await dispatch('pr_comment', { pr: 123, repo: 'owner/repo', body: 'draft body' }, env);
  assert.equal(res.ok, true);
  assert.equal(calls.length, 0);
  assert.match(res.text, /draft body/);
});

test('pr_comment with dryRun true also stays a draft', async () => {
  const { env, calls } = makeEnv();
  const res = await dispatch('pr_comment', { pr: 123, repo: 'owner/repo', body: 'draft body', dryRun: true }, env);
  assert.equal(res.ok, true);
  assert.equal(calls.length, 0);
});

test('pr_comment posts only with explicit dryRun false', async () => {
  const { env, calls } = makeEnv();
  const res = await dispatch('pr_comment', { pr: 123, repo: 'owner/repo', body: 'post body', dryRun: false }, env);
  assert.equal(res.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'gh');
  assert.deepEqual(calls[0].args, ['pr', 'comment', '123', '--repo', 'owner/repo', '--body-file', '-']);
  assert.equal(calls[0].opts?.input, 'post body');
  assert.deepEqual(JSON.parse(res.text), {
    posted: true,
    repo: 'owner/repo',
    pr: 123,
    url: 'https://github.com/owner/repo/pull/123#issuecomment-1',
  });
});
