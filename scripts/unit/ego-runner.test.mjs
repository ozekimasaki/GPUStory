import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('../run-ego.mjs', import.meta.url));

test('diagnostics retain page warnings and failed requests across event batches', async () => {
  const { createDiagnostics, collectDiagnostics } = await import('../lib/ego-driver.mjs');
  const batches = [
    [
      { method: 'Runtime.executionContextCreated', params: { context: { id: 1, auxData: { isDefault: true } } } },
      { method: 'Runtime.executionContextCreated', params: { context: { id: 2, auxData: { isDefault: false } } } },
      { method: 'Runtime.consoleAPICalled', params: { type: 'warning', executionContextId: 1, args: [{ value: 'page warning' }] } },
      { method: 'Runtime.consoleAPICalled', params: { type: 'error', executionContextId: 2, args: [{ value: 'extension error' }] } },
      { method: 'Network.requestWillBeSent', params: { requestId: 'asset', request: { url: 'http://localhost:5174/asset.js' } } },
    ],
    [
      { method: 'Network.loadingFailed', params: { requestId: 'asset', errorText: 'net::ERR_FAILED' } },
      { method: 'Network.loadingFailed', params: { requestId: 'navigation', errorText: 'net::ERR_ABORTED', canceled: true } },
      { method: 'Runtime.consoleAPICalled', params: { type: 'error', executionContextId: 1, args: [{ value: 'page error' }] } },
    ],
  ];
  const page = { events: async () => batches.shift() };
  const diag = createDiagnostics();
  await collectDiagnostics(page, diag);
  await collectDiagnostics(page, diag);
  assert.deepEqual(diag.warnings, ['page warning']);
  assert.deepEqual(diag.errors, ['page error']);
  assert.deepEqual(diag.extensionErrors, ['extension error']);
  assert.equal(diag.failedRequests.length, 2);
  assert.equal(diag.failedRequests[0].url, 'http://localhost:5174/asset.js');
  assert.equal(diag.failedRequests[1].canceled, true);
  assert.deepEqual(diag.badResponses, ['net::ERR_FAILED http://localhost:5174/asset.js']);
});

test('runner captures stderr markers and only cleans up after explicit success', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'storycanvas-runner-'));
  try {
    const executable = path.join(dir, 'ego-browser');
    const target = path.join(dir, 'verify.mjs');
    const trace = path.join(dir, 'cleanup');
    await writeFile(target, 'export async function run() { return { ok: true }; }');
    await writeFile(executable, `#!${process.execPath}
import { writeFileSync } from 'node:fs';
let code = '';
for await (const chunk of process.stdin) code += chunk;
if (code.includes('task.finish')) {
  writeFileSync(process.env.RUNNER_TRACE, 'finished');
} else {
  process.stderr.write(process.env.RUNNER_OUTPUT);
  process.exitCode = Number(process.env.RUNNER_EXIT);
}
`, { mode: 0o700 });
    const run = (output, exit = 0) => spawnSync(process.execPath, [runner, target], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, RUNNER_OUTPUT: output, RUNNER_EXIT: String(exit), RUNNER_TRACE: trace },
    });
    for (const output of ['', 'EGO_RESULT {}\n', 'EGO_RESULT broken\n', 'EGO_RESULT {"ok":false}\n']) {
      assert.equal(run(output).status, 1);
      await assert.rejects(readFile(trace));
    }
    for (const finishing of ['{"length":0}', 'null', '[{"name":1,"keep":[]}]', '[{"name":"test","keep":"p1"}]']) {
      const result = run(`EGO_FINISH ${finishing}\nEGO_RESULT {"ok":true}\n`);
      assert.equal(result.status, 1, result.stderr);
      await assert.rejects(readFile(trace));
    }
    const success = 'EGO_FINISH [{"name":"test","keep":[]}]\nEGO_RESULT {"ok":true}\n';
    assert.equal(run(success, 1).status, 1);
    await assert.rejects(readFile(trace));
    const result = run(success);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(trace, 'utf8'), 'finished');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
