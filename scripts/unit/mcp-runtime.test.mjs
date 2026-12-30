import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serverFetch } from '../../mcp/runtime.mjs';
import { ERROR_CODES } from '../../runtime/core.mjs';

const token = 'a'.repeat(64);

test('serverFetch finds the private token from a nested working directory', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-mcp-token-'));
  const originalFetch = globalThis.fetch;
  try {
    await fs.mkdir(path.join(root, '.storycanvas'));
    await fs.writeFile(path.join(root, '.storycanvas', 'agent-token-5174'), token);
    const nested = path.join(root, 'packages', 'ui');
    await fs.mkdir(nested, { recursive: true });
    let seen;
    globalThis.fetch = async (url, init) => {
      seen = { url: String(url), init };
      return new Response('{}');
    };
    await serverFetch('http://localhost:5174', '/__storycanvas/ai/status', {}, { repoDir: nested });
    assert.equal(seen.url, 'http://localhost:5174/__storycanvas/ai/status');
    assert.equal(new Headers(seen.init.headers).get('x-storycanvas-token'), token);
    assert.equal(seen.init.redirect, 'error');
  } finally {
    globalThis.fetch = originalFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('serverFetch reports an actionable error when no token exists for the port', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-mcp-missing-'));
  try {
    assert.throws(
      () => serverFetch('http://localhost:5174', '/__storycanvas/ai/status', {}, { repoDir: root }),
      (error) => error.code === ERROR_CODES.NOT_FOUND
        && error.message.includes('5174')
        && error.message.includes('STORYCANVAS_REPO_DIR'),
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
