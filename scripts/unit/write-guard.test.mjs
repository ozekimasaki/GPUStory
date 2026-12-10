import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HttpError, atomicWrite, resolveWritePath } from '../../vite/write-guard.ts';

const makeState = (root) => ({
  root,
  mode: 'development',
  flags: { roots: ['src/stories/generated', 'src/components/generated', 'out'] },
});

test('resolveWritePath accepts paths inside allowed roots', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-guard-'));
  try {
    const state = makeState(root);
    const { abs, rel } = resolveWritePath(state, 'out/exports/a/Button.tsx', { ext: ['.tsx'] });
    assert.equal(rel, 'out/exports/a/Button.tsx');
    assert.equal(abs, path.join(root, 'out/exports/a/Button.tsx'));
    resolveWritePath(state, 'src/components/generated/Card.tsx', { ext: ['.tsx'] });
    resolveWritePath(state, 'src/stories/generated/gen-a.story.json', { ext: ['.json'] });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveWritePath rejects escapes, deny segments, bad extensions and symlinks', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-guard-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-outside-'));
  try {
    const state = makeState(root);
    const status = (fn) => {
      try {
        fn();
        return 0;
      } catch (e) {
        assert.ok(e instanceof HttpError, String(e));
        return e.status;
      }
    };
    assert.equal(status(() => resolveWritePath(state, '/etc/passwd')), 400);
    assert.equal(status(() => resolveWritePath(state, '../escape.txt')), 400);
    assert.equal(status(() => resolveWritePath(state, 'src/elsewhere/x.ts')), 403);
    assert.equal(status(() => resolveWritePath(state, 'out/.git/config.json', { ext: ['.json'] })), 403);
    assert.equal(status(() => resolveWritePath(state, 'out/.env.local', { ext: ['.local'] })), 403);
    assert.equal(status(() => resolveWritePath(state, 'out/file.exe')), 400);
    assert.equal(status(() => resolveWritePath(state, 'out/file.tsx', { ext: ['.json'] })), 400);

    fs.mkdirSync(path.join(root, 'out'), { recursive: true });
    fs.symlinkSync(outside, path.join(root, 'out/link'));
    assert.equal(status(() => resolveWritePath(state, 'out/link/evil.json', { ext: ['.json'] })), 403);
    assert.ok(fs.existsSync(outside));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('atomicWrite refuses overwrite unless allowed and writes atomically', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-write-'));
  try {
    const file = path.join(root, 'out', 'note.txt');
    await atomicWrite(file, Buffer.from('one'), false);
    assert.equal(await fsp.readFile(file, 'utf8'), 'one');

    await assert.rejects(() => atomicWrite(file, Buffer.from('two'), false), (e) => e instanceof HttpError && e.status === 409);
    assert.equal(await fsp.readFile(file, 'utf8'), 'one');

    await atomicWrite(file, Buffer.from('two'), true);
    assert.equal(await fsp.readFile(file, 'utf8'), 'two');
    const leftovers = (await fsp.readdir(path.dirname(file))).filter((n) => n.includes('.tmp-'));
    assert.deepEqual(leftovers, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
