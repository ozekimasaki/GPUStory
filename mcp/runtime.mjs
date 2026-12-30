import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ERROR_CODES } from '../runtime/core.mjs';

const DEFAULT_BASE = 'http://localhost:5174';

/** Error に安定コードを付ける（dispatch / テストは code で判定する）。 */
function coded(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** `--base <url>` > STORYCANVAS_URL > 既定値。 */
export function resolveBase(argv = process.argv, env = process.env) {
  const at = argv.indexOf('--base');
  return (at !== -1 ? argv[at + 1] : env.STORYCANVAS_URL) ?? DEFAULT_BASE;
}

function findToken(repoDir, port) {
  const name = `agent-token-${port}`;
  let directory = path.resolve(repoDir);
  for (;;) {
    const file = path.join(directory, '.storycanvas', name);
    try {
      if (statSync(file).isFile()) return readFileSync(file, 'utf8').trim();
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
    const parent = path.dirname(directory);
    if (parent === directory) {
      throw coded(
        `No dev-server token for port ${port} under ${path.resolve(repoDir)} or its ancestors. Start the StoryCanvas dev server for that port or set STORYCANVAS_REPO_DIR to the project root.`,
        ERROR_CODES.NOT_FOUND,
      );
    }
    directory = parent;
  }
}

export function serverFetch(base, input, init, { repoDir = process.env.STORYCANVAS_REPO_DIR ?? process.cwd() } = {}) {
  const server = new URL(base);
  const url = new URL(input, `${server.origin}/`);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(server.hostname) || url.origin !== server.origin || !url.pathname.startsWith('/__storycanvas/')) {
    throw coded('Agent requests must target the local dev server', ERROR_CODES.FORBIDDEN_ORIGIN);
  }
  const port = server.port || (server.protocol === 'https:' ? '443' : '80');
  const token = findToken(repoDir, port);
  const headers = new Headers(init?.headers);
  headers.set('x-storycanvas-token', token);
  return fetch(url, { ...init, headers, redirect: 'error' });
}

/** コアの server 側ツールが使う I/O。MCP と CLI が同じ実装を共有する。 */
export function createServerCaps({ base, repoDir, timeoutMs = 12000 } = {}) {
  const API = `${String(base).replace(/\/$/, '')}/__storycanvas/agent`;

  const http = async (path, init) => {
    const r = await serverFetch(base, API + path, init, { repoDir });
    if (r.status === 204) return { status: r.status, body: null };
    const text = await r.text();
    let body = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { error: text.slice(0, 500) };
      }
    }
    return { status: r.status, body };
  };

  const json = (method, body) => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  const requestPage = async (req, timeout = timeoutMs) => {
    const q = await http('/requests', json('POST', req));
    if (q.status !== 200) {
      const detail = q.body?.error ? `: ${q.body.error}` : '';
      const code = typeof q.body?.code === 'string' ? q.body.code : ERROR_CODES.PAGE_ERROR;
      throw coded(`dev server rejected the request (${q.status})${detail}`, code);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await serverFetch(base, `${API}/results/${req.id}`, { signal: ctrl.signal }, { repoDir });
      if (r.status === 404) {
        const body = await r.json().catch(() => null);
        const code = body?.code === ERROR_CODES.TIMEOUT ? ERROR_CODES.TIMEOUT : ERROR_CODES.NO_PAGE;
        throw coded('page not connected (dev server + tab required)', code);
      }
      if (!r.ok) throw coded(`result ${r.status}`, ERROR_CODES.PAGE_ERROR);
      return await r.json();
    } catch (error) {
      if (error?.name === 'AbortError') throw coded(`page timeout ${timeout}ms`, ERROR_CODES.TIMEOUT);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };

  let capsCache = null;
  /** 能力の照会。既定 5 秒キャッシュ（tools/list の絞り込みなどで連打しないため）。 */
  const capabilities = async ({ refresh = false } = {}) => {
    if (!refresh && capsCache && Date.now() - capsCache.at < 5000) return capsCache.value;
    const r = await http('/capabilities');
    if (r.status !== 200) {
      const detail = r.body?.error ? `: ${r.body.error}` : '';
      const code = typeof r.body?.code === 'string' ? r.body.code : ERROR_CODES.HTTP_ERROR;
      throw coded(`capabilities unavailable (${r.status})${detail}`, code);
    }
    capsCache = { at: Date.now(), value: r.body };
    return r.body;
  };

  /** shell を介さない spawn。トークンは扱わず、既存の gh 認証をそのまま使う。 */
  const run = (cmd, args, { input, timeout = 30000 } = {}) =>
    new Promise((resolve) => {
      const child = spawn(cmd, args, { cwd: repoDir ?? process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('error', (e) => {
        clearTimeout(timer);
        resolve({ code: -1, out, err: String(e?.message ?? e) });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, out, err });
      });
      child.stdin.end(input ?? '');
    });

  return {
    get: (path) => http(path),
    post: (path, body) => http(path, json('POST', body)),
    patch: (path, body) => http(path, json('PATCH', body)),
    del: (path) => http(path, { method: 'DELETE' }),
    requestPage,
    capabilities,
    run,
    newId: () => randomUUID(),
  };
}

/** ページ側ツールをタブへ転送する dispatch 環境。 */
export function createToolEnv(caps, { pageTimeoutMs = 20000 } = {}) {
  return {
    server: caps,
    async forward(name, args) {
      const r = await caps.requestPage({ id: caps.newId(), kind: 'tool', name, arguments: args }, pageTimeoutMs);
      // ページ側ツールが失敗しても result は返るので、その文言とコードをそのまま伝える。
      if (r.result) return r.result;
      return { ok: false, text: r.error ?? 'page error', ...(r.code ? { code: r.code } : {}) };
    },
  };
}
