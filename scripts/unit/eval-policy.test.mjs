import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { EVAL_LIMITS, permissionFlags, resolveReadPath, resolveWriteTarget } from '../../vite/eval-policy.mjs';

async function fixture() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-eval-policy-'));
  const root = path.join(base, 'root');
  await fs.mkdir(path.join(root, 'out', 'nested'), { recursive: true });
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.mkdir(path.join(root, '.storycanvas'), { recursive: true });
  await fs.writeFile(path.join(root, 'package.json'), '{"name":"fixture"}\n');
  await fs.writeFile(path.join(root, 'out', 'nested', 'a.txt'), 'a\n');
  await fs.writeFile(path.join(root, '.env'), 'SECRET=1\n');
  await fs.writeFile(path.join(root, '.env.local'), 'SECRET=2\n');
  await fs.writeFile(path.join(root, '.git', 'config'), '[core]\n');
  await fs.writeFile(path.join(root, '.storycanvas', 'state.json'), '{}\n');
  return {
    base,
    root,
    cleanup: () => fs.rm(base, { recursive: true, force: true }),
  };
}

test('resolveReadPath accepts project files and rejects escapes, secrets and internals', async () => {
  const f = await fixture();
  try {
    const ok = await resolveReadPath(f.root, 'package.json');
    assert.equal(ok.rel, 'package.json');
    assert.equal(ok.abs, await fs.realpath(path.join(f.root, 'package.json')));

    await assert.rejects(resolveReadPath(f.root, '../package.json'), /許可ルート外/);
    await assert.rejects(resolveReadPath(f.root, path.join(f.base, 'root', 'package.json') + '/../../../etc/passwd'), /許可ルート外/);
    await assert.rejects(resolveReadPath(f.root, '.env'), /許可していない/);
    await assert.rejects(resolveReadPath(f.root, '.env.local'), /許可していない/);
    await assert.rejects(resolveReadPath(f.root, '.git/config'), /許可していない/);
    await assert.rejects(resolveReadPath(f.root, '.storycanvas/state.json'), /許可していない/);
    await assert.rejects(resolveReadPath(f.root, 'package.json\0.txt'), /NUL/);
    await assert.rejects(resolveReadPath(f.root, ''), /path/);

    await fs.symlink('/etc/passwd', path.join(f.root, 'src', 'escape'));
    await assert.rejects(resolveReadPath(f.root, 'src/escape'), /symlink が許可ルート外/);
  } finally {
    await f.cleanup();
  }
});

test('resolveWriteTarget is limited to configured roots and blocks symlink parents', async () => {
  const f = await fixture();
  try {
    const ok = await resolveWriteTarget(f.root, ['out'], 'out/nested/new.txt');
    assert.equal(ok.rel, path.join('out', 'nested', 'new.txt'));

    await assert.rejects(resolveWriteTarget(f.root, ['out'], 'src/new.txt'), /書き込み許可ルート外/);
    await assert.rejects(resolveWriteTarget(f.root, ['out'], 'out/../src/new.txt'), /許可ルート外|書き込み許可ルート外/);
    await assert.rejects(resolveWriteTarget(f.root, ['out'], '.env'), /許可していない/);

    await fs.symlink(path.join(f.root, 'src'), path.join(f.root, 'out', 'escape'));
    await assert.rejects(resolveWriteTarget(f.root, ['out'], 'out/escape/new.txt'), /symlink|書き込み許可ルート外/);
  } finally {
    await f.cleanup();
  }
});

test('permissionFlags only emits absolute allow lists for the project and worker', () => {
  const root = path.resolve('/tmp/sc-eval-root');
  const worker = path.join(root, 'vite', 'eval-node-worker.mjs');
  const flags = permissionFlags(root, worker, ['out', '../escape']);
  if (flags.length === 0) return;
  assert.ok(flags[0] === '--permission' || flags[0] === '--experimental-permission');
  assert.ok(flags.includes(`--allow-fs-read=${root}`));
  assert.ok(flags.includes(`--allow-fs-read=${worker}`));
  assert.ok(flags.includes(`--allow-fs-read=${path.join(root, 'out')}`));
  assert.ok(flags.includes(`--allow-fs-write=${path.join(root, 'out')}`));
  assert.ok(!flags.some((flag) => flag.includes('escape')));

  const netted = permissionFlags(root, worker, [], true);
  if (process.allowedNodeEnvironmentFlags.has('--allow-net')) {
    assert.ok(netted.includes('--allow-net'));
    assert.ok(!flags.includes('--allow-net'));
  }
});

test('eval limits keep byte, call and output caps bounded', () => {
  assert.ok(EVAL_LIMITS.readBytes <= 1024 * 1024);
  assert.ok(EVAL_LIMITS.writeBytes <= 1024 * 1024);
  assert.ok(EVAL_LIMITS.readCalls <= 100);
  assert.ok(EVAL_LIMITS.writeCalls <= 20);
  assert.ok(EVAL_LIMITS.netCalls <= 10);
  assert.ok(EVAL_LIMITS.netBytes <= 1024 * 1024);
  assert.ok(EVAL_LIMITS.outputBytes <= 256 * 1024);
  assert.ok(EVAL_LIMITS.logBytes <= 8 * 1024);
  assert.ok(EVAL_LIMITS.logLines <= 200);
});