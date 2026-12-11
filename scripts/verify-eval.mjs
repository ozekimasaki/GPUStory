// eval_page / eval_node の検証。
//
// 1) DOM モード（既定）のサーバー: ページ sandbox の分離と timeout、eval_node の
//    capability API（読み取り専用 fs / net 拒否 / child 廃止 / 呼び出し上限 /
//    サイズ上限 / 子プロセスの timeout kill / OOM）。
// 2) worker モード + write 許可のサーバー: Blob Worker の timeout がメインスレッドを
//    塞がないこと、write ルート内だけ書き込めること、allowlist の fetch が通ること。
//
// 失敗は安定コード（E_*）で判定し、日本語の文言一致はしない。
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openSpace, finish, gotoReady } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';
import { callTool, expectErrorCode, waitFor } from './lib/e2e-kit.mjs';
import { ERROR_CODES } from '../src/core/errors.ts';

const PORT = 5199;
const WORKER_PORT = 5198;
const execFileP = promisify(execFile);

async function leftoverEvalChildren() {
  try {
    const { stdout } = await execFileP('pgrep', ['-f', 'eval-node-worker\\.mjs']);
    return stdout.trim().split('\n').filter(Boolean);
  } catch (error) {
    if (error?.code === 1) return [];
    throw error;
  }
}

function textOf(result) {
  return String(result?.envelope?.error ?? result?.json?.error ?? result?.text ?? '').slice(0, 300);
}

export async function run(ego, _args, opts = {}) {
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const nodePath = opts.node ?? process.execPath;
  const { task, page } = await openSpace(ego);
  const checks = {};
  let client = null;
  let server = null;

  const connect = async (base) => {
    await client?.close().catch(() => {});
    client = new Client({ name: 'storycanvas-eval', version: '0.0.1' });
    await client.connect(new StdioClientTransport({ command: nodePath, args: [`${root}/mcp/server.mjs`, '--base', base] }));
  };

  const largeFile = path.join(root, 'out', 'eval-verify-large.txt');
  const writeFile = path.join(root, 'out', 'eval-verify-write.txt');

  try {
    server = await startVite({
      root,
      port: PORT,
      node: nodePath,
      env: { STORYCANVAS_ALLOW_EVAL_PAGE: '1', STORYCANVAS_ALLOW_EVAL_NODE: '1' },
    });
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    await connect(server.base);
    const call = (name, args = {}) => callTool(client, name, args);

    const caps = await call('capabilities');
    const flags = caps.json?.server;
    checks.flags = flags?.evalPage === true && flags?.evalNode === true && flags?.write === false;

    const pageOk = await call('eval_page', { code: 'const doubled = 21 * 2; return { answer: doubled, keys: Object.keys(window).length > 0 };' });
    checks.pageEval = !pageOk.isError && pageOk.json?.answer === 42 && pageOk.json?.keys === true;
    if (!checks.pageEval) console.log('pageEval', textOf(pageOk));

    const pageIso = await call('eval_page', {
      code: `
        let parentDoc = 'leak', storage = 'leak', net = 'leak';
        try { if (window.parent.document) parentDoc = 'leak'; } catch { parentDoc = 'blocked'; }
        try { localStorage.getItem('x'); } catch { storage = 'blocked'; }
        try { await fetch(${JSON.stringify(`${server.base}/capabilities`)}); net = 'leak'; } catch { net = 'blocked'; }
        return { origin: location.origin, parentDoc, storage, net };`,
    });
    checks.pageIsolation =
      !pageIso.isError &&
      pageIso.json?.origin === 'null' &&
      pageIso.json?.parentDoc === 'blocked' &&
      pageIso.json?.storage === 'blocked' &&
      pageIso.json?.net === 'blocked';
    if (!checks.pageIsolation) console.log('pageIsolation', pageIso.text.slice(0, 400));

    const pageTimeout = await call('eval_page', { code: 'await new Promise((r) => setTimeout(r, 5000)); return 1;', timeoutMs: 300 });
    await expectErrorCode(pageTimeout, ERROR_CODES.TIMEOUT, { label: 'eval_page timeout' });
    checks.pageTimeout = true;

    const nodeIso = await call('eval_node', {
      code: 'return { require: typeof require, process: typeof process, fetch: typeof fetch, fs: typeof fs };',
    });
    checks.nodeIsolation =
      !nodeIso.isError &&
      nodeIso.json?.require === 'undefined' &&
      nodeIso.json?.process === 'undefined' &&
      nodeIso.json?.fetch === 'undefined' &&
      nodeIso.json?.fs === 'undefined';
    if (!checks.nodeIsolation) console.log('nodeIsolation', textOf(nodeIso));

    const nodeRequire = await call('eval_node', {
      code: 'return require("node:fs");',
      allow: ['fs'],
    });
    await expectErrorCode(nodeRequire, ERROR_CODES.EXECUTION_FAILED, { label: 'eval_node require is gone' });
    checks.nodeRequireGone = true;

    const nodeRead = await call('eval_node', {
      code: 'const text = await fs.readText("package.json"); const pkg = JSON.parse(text); return { name: pkg.name, entries: (await fs.readDir(".")).slice(0, 2), exists: await fs.exists("package.json"), st: await fs.stat("package.json") };',
      allow: ['fs'],
    });
    checks.nodeRead =
      !nodeRead.isError &&
      typeof nodeRead.json?.name === 'string' &&
      nodeRead.json?.exists === true &&
      nodeRead.json?.st?.file === true &&
      Array.isArray(nodeRead.json?.entries) &&
      nodeRead.json.entries.length === 2;
    if (!checks.nodeRead) console.log('nodeRead', textOf(nodeRead));

    const readOutside = await call('eval_node', { code: 'return fs.readText("../secret.txt");', allow: ['fs'] });
    await expectErrorCode(readOutside, ERROR_CODES.OUTSIDE_ROOT, { label: 'eval_node read outside root' });
    checks.nodeReadOutside = true;

    const readDenied = await call('eval_node', { code: 'return fs.readText(".env");', allow: ['fs'] });
    await expectErrorCode(readDenied, ERROR_CODES.FORBIDDEN_PATH, { label: 'eval_node read denied path' });
    checks.nodeReadDenied = true;

    await fs.mkdir(path.dirname(largeFile), { recursive: true });
    await fs.writeFile(largeFile, 'x'.repeat(1024 * 1024 + 1024), 'utf8');
    const readLarge = await call('eval_node', { code: 'return fs.readText("out/eval-verify-large.txt");', allow: ['fs'] });
    await expectErrorCode(readLarge, ERROR_CODES.TOO_LARGE, { label: 'eval_node read over 1MB' });
    checks.nodeReadTooLarge = true;

    const callCap = await call('eval_node', {
      code: 'await Promise.all(Array.from({ length: 101 }, () => fs.exists("package.json"))); return "done";',
      allow: ['fs'],
    });
    await expectErrorCode(callCap, ERROR_CODES.TOO_LARGE, { label: 'eval_node read call cap' });
    checks.nodeCallCap = true;

    const child = await call('eval_node', { code: 'return 1;', allow: ['child'] });
    await expectErrorCode(child, ERROR_CODES.DISABLED, { label: 'eval_node child disabled' });
    checks.nodeChildDisabled = true;

    const netDenied = await call('eval_node', {
      code: `return fetch(${JSON.stringify(`${server.base}/capabilities`)});`,
      allow: ['net'],
    });
    await expectErrorCode(netDenied, ERROR_CODES.FORBIDDEN_ORIGIN, { label: 'eval_node net origin deny' });
    checks.nodeNetDenied = true;

    const started = Date.now();
    const nodeTimeout = await call('eval_node', { code: 'while (true) {}', timeoutMs: 1200 });
    const elapsed = Date.now() - started;
    await expectErrorCode(nodeTimeout, ERROR_CODES.TIMEOUT, { label: 'eval_node timeout' });
    const leftovers = await waitFor(async () => {
      const pids = await leftoverEvalChildren();
      return pids.length === 0 ? true : null;
    }, { timeout: 5000, label: 'eval_node 子プロセスの後始末' });
    checks.nodeTimeout = elapsed < 6000 && leftovers === true;
    if (!checks.nodeTimeout) console.log('nodeTimeout', elapsed, textOf(nodeTimeout));

    const nodeOom = await call('eval_node', {
      code: 'const a = []; while (true) a.push(new Array(1e6).fill(1));',
      timeoutMs: 20000,
    });
    await expectErrorCode(nodeOom, ERROR_CODES.EXECUTION_FAILED, { label: 'eval_node OOM' });
    checks.nodeOom = /128MB|heap|memory/i.test(textOf(nodeOom));
    if (!checks.nodeOom) console.log('nodeOom', textOf(nodeOom));

    const nodeError = await call('eval_node', { code: 'throw new Error("boom");', timeoutMs: 2000 });
    await expectErrorCode(nodeError, ERROR_CODES.EXECUTION_FAILED, { label: 'eval_node の例外' });
    checks.nodeError = true;

    const writeOff = await call('eval_node', {
      code: 'return { write: typeof fs.writeText };',
      allow: ['fs'],
    });
    checks.nodeWriteOff = !writeOff.isError && writeOff.json?.write === 'undefined';

    const writeTool = await call('write_file', { path: 'out/eval-should-not-write.txt', content: 'x' });
    await expectErrorCode(writeTool, ERROR_CODES.DISABLED, { label: 'write_file (write off)' });
    checks.writeToolOff = true;

    await fs.mkdir('/Users/hypersthene/lab/GPUStory-verify', { recursive: true });
    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/eval-dom.png' });

    // ---- worker モード + write 許可 + fetch allowlist ----
    await client.close();
    client = null;
    await server.stop();
    server = null;

    const workerOrigin = `http://localhost:${WORKER_PORT}`;
    server = await startVite({
      root,
      port: WORKER_PORT,
      node: nodePath,
      env: {
        STORYCANVAS_ALLOW_EVAL_PAGE: '1',
        STORYCANVAS_ALLOW_EVAL_NODE: '1',
        STORYCANVAS_EVAL_PAGE_MODE: 'worker',
        STORYCANVAS_ALLOW_WRITE: '1',
        STORYCANVAS_WRITE_ROOTS: 'out',
        STORYCANVAS_FETCH_ORIGINS: workerOrigin,
      },
    });
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    await connect(server.base);
    const callW = (name, args = {}) => callTool(client, name, args);

    const workerCaps = await callW('capabilities');
    checks.workerFlags = workerCaps.json?.server?.write === true;

    const workerBasic = await callW('eval_page', {
      code: 'return { answer: 21 * 2, window: typeof window, self: typeof self, doc: typeof document, storage: typeof localStorage };',
    });
    checks.pageWorkerBasic =
      !workerBasic.isError &&
      workerBasic.json?.answer === 42 &&
      workerBasic.json?.window === 'undefined' &&
      workerBasic.json?.self === 'object' &&
      workerBasic.json?.doc === 'undefined' &&
      workerBasic.json?.storage === 'undefined';
    if (!checks.pageWorkerBasic) console.log('pageWorkerBasic', textOf(workerBasic));

    const workerTimeout = await callW('eval_page', { code: 'while (true) {}', timeoutMs: 300 });
    await expectErrorCode(workerTimeout, ERROR_CODES.TIMEOUT, { label: 'eval_page worker timeout' });
    const tProbe = Date.now();
    const probe = await page.evaluate(() => window.__scCanvas?.getStats?.().pending ?? -1);
    const probeMs = Date.now() - tProbe;
    checks.pageWorkerNoBlock = probeMs < 2000 && probe !== undefined;
    if (!checks.pageWorkerNoBlock) console.log('pageWorkerNoBlock', probeMs, probe);

    const workerNet = await callW('eval_page', {
      code: `try { await fetch(${JSON.stringify(`${server.base}/capabilities`)}); return { net: 'leak' }; } catch { return { net: 'blocked' }; }`,
    });
    checks.pageWorkerNetBlocked = !workerNet.isError && workerNet.json?.net === 'blocked';

    const netAllowed = await callW('eval_node', {
      code: `const r = await fetch(${JSON.stringify(`${workerOrigin}/capabilities`)}); return { status: r.status, ok: r.ok };`,
      allow: ['net'],
    });
    checks.nodeNetAllowed = !netAllowed.isError && netAllowed.json?.status === 200 && netAllowed.json?.ok === true;
    if (!checks.nodeNetAllowed) console.log('nodeNetAllowed', textOf(netAllowed));

    const writeOk = await callW('eval_node', {
      code: 'return fs.writeText("out/eval-verify-write.txt", "written-by-eval");',
      allow: ['fs'],
    });
    const stored = await fs.readFile(writeFile, 'utf8').catch(() => '');
    checks.nodeWriteAllowed = !writeOk.isError && writeOk.json?.bytes === 15 && stored === 'written-by-eval';
    if (!checks.nodeWriteAllowed) console.log('nodeWriteAllowed', textOf(writeOk), stored);

    const writeEscape = await callW('eval_node', { code: 'return fs.writeText("../eval-escape.txt", "x");', allow: ['fs'] });
    await expectErrorCode(writeEscape, ERROR_CODES.OUTSIDE_ROOT, { label: 'eval_node write outside roots' });
    checks.nodeWriteEscape = true;

    const writeDenied = await callW('eval_node', { code: 'return fs.writeText(".storycanvas/eval.txt", "x");', allow: ['fs'] });
    await expectErrorCode(writeDenied, ERROR_CODES.FORBIDDEN_PATH, { label: 'eval_node write denied path' });
    checks.nodeWriteDenied = true;

    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/eval-worker.png' });
    console.log('EVAL', JSON.stringify({ checks, workerProbeMs: probeMs, workerTimeout: textOf(workerTimeout) }, null, 2));
    return { ok: Object.values(checks).every(Boolean) };
  } finally {
    await fs.rm(largeFile, { force: true }).catch(() => {});
    await fs.rm(writeFile, { force: true }).catch(() => {});
    try {
      await client?.close();
    } catch {
      // 接続前失敗
    }
    await finish(task);
    await server?.stop();
  }
}