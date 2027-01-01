// 検証用に独立した Vite dev サーバーを起動する。フラグを env で固定し、
// 既存の dev サーバーや .env.local の設定に左右されないようにする。
import { spawn } from 'node:child_process';
import path from 'node:path';
import { serverFetch } from '../../mcp/runtime.mjs';
import { fileURLToPath } from 'node:url';

export function verifyFetch(input, init) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  return serverFetch(new URL(input).origin, input, init, { repoDir: root });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startVite({ root, port, env = {}, node = process.execPath }) {
  const bin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(node, [bin, '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const url = `http://localhost:${port}/`;
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      const r = await fetch(url);
      if (r.ok) break;
    } catch {}
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error(`vite が起動しませんでした (${port})\n${log.slice(-1200)}`);
    }
    await sleep(200);
  }
  return {
    url,
    base: url.replace(/\/$/, ''),
    log: () => log,
    async stop() {
      if (child.exitCode !== null) return;
      child.kill('SIGTERM');
      const until = Date.now() + 5000;
      while (child.exitCode === null && Date.now() < until) await sleep(50);
      if (child.exitCode === null) child.kill('SIGKILL');
    },
  };
}
