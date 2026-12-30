import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { guardRequest } from '../../vite/origin-guard.ts';
import { appendPrivateFile, assertPrivatePath, prepareTokenDirectory } from '../../vite/private-storage.ts';
import { HttpError } from '../../vite/write-guard.ts';
import { ERROR_CODES } from '../../src/core/errors.ts';

const token = 'a'.repeat(64);
const request = (headers = {}, method = 'GET') => ({
  method,
  headers: { host: 'localhost:5174', 'x-storycanvas-token': token, ...headers },
  socket: { localPort: 5174 },
});
const options = { token, origins: ['http://localhost:5174'] };
const forbidden = (fn) => assert.throws(fn, (error) =>
  error instanceof HttpError && error.status === 403 && error.code === ERROR_CODES.FORBIDDEN_ORIGIN);

test('local authenticated requests support all methods and absent Origin', () => {
  for (const method of ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']) {
    guardRequest(request({}, method), options);
    guardRequest(request({ origin: 'http://localhost:5174' }, method), options);
  }
  guardRequest(request({ host: '127.0.0.1:5174', origin: 'http://127.0.0.1:5174' }), options);
  guardRequest(request({ host: '[::1]:5174', origin: 'http://[::1]:5174' }), options);
});

test('missing, wrong, repeated and non-ASCII tokens fail closed', () => {
  for (const supplied of [undefined, '', 'b'.repeat(64), 'a'.repeat(63), 'é'.repeat(64), [token, token]]) {
    forbidden(() => guardRequest(request({ 'x-storycanvas-token': supplied }), options));
  }
});

test('foreign and null Origins are rejected even with a valid token', () => {
  for (const origin of ['https://evil.example', 'null', 'http://localhost:5173', ['http://localhost:5174']]) {
    forbidden(() => guardRequest(request({ origin }), options));
  }
});

test('rebound Hosts and mismatched ports cannot be authorized by forwarded headers', () => {
  for (const host of ['evil.example:5174', 'localhost:5173', 'localhost', 'localhost:5174@evil.example', undefined]) {
    forbidden(() => guardRequest(request({ host, 'x-forwarded-host': 'localhost:5174', 'x-forwarded-proto': 'http' }), options));
  }
});

test('token directory preparation creates a private directory and rejects symlinks or files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-token-dir-'));
  try {
    const dir = path.join(root, '.storycanvas');
    prepareTokenDirectory(dir);
    assert.equal((await fs.lstat(dir)).mode & 0o777, 0o700);
    prepareTokenDirectory(dir);

    const file = path.join(root, 'not-a-directory');
    await fs.writeFile(file, 'x');
    assert.throws(() => prepareTokenDirectory(file), /not a directory/);

    const target = path.join(root, 'target');
    await fs.mkdir(target);
    const link = path.join(root, 'symlinked');
    await fs.symlink(target, link, 'dir');
    assert.throws(() => prepareTokenDirectory(link), /must not be a symlink/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('private storage rejects symlinked subpaths and audit files without writing outside', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-private-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-outside-'));
  try {
    const dir = path.join(root, '.storycanvas');
    prepareTokenDirectory(dir);
    await fs.symlink(outside, path.join(dir, 'export-snapshots'), 'dir');
    assert.throws(
      () => assertPrivatePath(root, 'export-snapshots/v1/story/file.json', 'file'),
      /must not contain a symlink/,
    );

    const externalAudit = path.join(outside, 'audit.jsonl');
    await fs.writeFile(externalAudit, 'existing\n');
    await fs.symlink(externalAudit, path.join(dir, 'audit.jsonl'));
    assert.throws(() => appendPrivateFile(root, 'audit.jsonl', 'new\n'), /must not contain a symlink/);
    assert.equal(await fs.readFile(externalAudit, 'utf8'), 'existing\n');
    assert.deepEqual(await fs.readdir(outside), ['audit.jsonl']);

    await fs.unlink(path.join(dir, 'audit.jsonl'));
    appendPrivateFile(root, 'audit.jsonl', 'inside\n');
    assert.equal(await fs.readFile(path.join(dir, 'audit.jsonl'), 'utf8'), 'inside\n');
    assert.equal((await fs.lstat(path.join(dir, 'audit.jsonl'))).mode & 0o777, 0o600);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});
