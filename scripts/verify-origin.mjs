import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { request } from 'node:http';
import { ERROR_CODES } from '../src/core/errors.ts';

export async function run() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const server = await createServer({
    root,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: 5196, strictPort: true },
  });
  try {
    await server.listen();
    const address = server.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const refused = async (endpoint, init) => {
      const response = await new Promise((resolve, reject) => {
        const call = request(`${base}${endpoint}`, init, (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode })));
          res.on('error', reject);
        });
        call.on('error', reject);
        call.end(init.body);
      });
      assert.equal(response.status, 403);
      const text = await response.text();
      if (text.startsWith('Blocked request. This host')) {
        assert.ok(init.headers?.host?.startsWith('evil.example:'));
      } else {
        assert.equal(JSON.parse(text).code, ERROR_CODES.FORBIDDEN_ORIGIN);
      }
    };
    await refused('/__storycanvas/agent/marks', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{}',
    });
    const tokenFile = path.join(root, '.storycanvas', `agent-token-${address.port}`);
    const token = (await readFile(tokenFile, 'utf8')).trim();
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal((await stat(tokenFile)).mode & 0o777, 0o600);
    const headers = { 'x-storycanvas-token': token };
    for (const endpoint of ['/__storycanvas/agent/marks', '/__storycanvas/agent/requests', '/__storycanvas/ai/status', '/__storycanvas/baselines/']) {
      await refused(endpoint, {});
      await refused(endpoint, { headers: { ...headers, origin: 'https://evil.example' } });
      await refused(endpoint, { headers: { ...headers, host: `evil.example:${address.port}` } });
      await refused(endpoint, { headers: { ...headers, origin: 'null' } });
      await refused(endpoint, { headers: { 'x-storycanvas-token': 'b'.repeat(64) } });
    }
    const marks = await fetch(`${base}/__storycanvas/agent/marks`, { headers });
    assert.equal(marks.status, 200);
    const status = await fetch(`${base}/__storycanvas/ai/status`, { headers });
    assert.equal(status.status, 200);
    const invalid = await fetch(`${base}/__storycanvas/agent/marks`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, ERROR_CODES.INVALID_BODY);
    const origin = base;
    const sameOrigin = await fetch(`${base}/__storycanvas/agent/marks`, { headers: { ...headers, origin } });
    assert.equal(sameOrigin.status, 200);
    for (const endpoint of [
      `/.storycanvas/agent-token-${address.port}`,
      `/.STORYCANVAS/agent-token-${address.port}`,
      `/%2estorycanvas/agent-token-${address.port}`,
      `/@fs/${tokenFile}`,
      `/@fs/${tokenFile.replace('.storycanvas', '%2estorycanvas')}`,
    ]) await refused(endpoint, {});
    await refused('/', { headers: { host: `evil.example:${address.port}` } });
    const injected = await server.transformIndexHtml('/', '<html><head></head><body></body></html>');
    assert.ok(injected.includes(token));
    const staticServer = await createServer({ root, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true } });
    try {
      const staticHtml = await staticServer.transformIndexHtml('/', '<html><head></head><body></body></html>');
      assert.ok(!staticHtml.includes('__STORYCANVAS_TOKEN__'));
    } finally {
      await staticServer.close();
    }
    await server.close();
    await assert.rejects(access(tokenFile), { code: 'ENOENT' });
    const restarted = await createServer({
      root,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { host: '127.0.0.1', port: address.port, strictPort: true },
    });
    try {
      await restarted.listen();
      const rotated = (await readFile(tokenFile, 'utf8')).trim();
      assert.notEqual(rotated, token);
      assert.equal((await fetch(`${base}/__storycanvas/agent/marks`, { headers })).status, 403);
      assert.equal((await fetch(`${base}/__storycanvas/agent/marks`, { headers: { 'x-storycanvas-token': rotated } })).status, 200);
    } finally {
      await restarted.close();
    }
    await assert.rejects(access(tokenFile), { code: 'ENOENT' });
    console.log('ORIGIN_GUARD', JSON.stringify({ ok: true, port: address.port, rotation: true, privatePaths: 5 }));
    return { ok: true };
  } finally {
    await server.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await run();
}
