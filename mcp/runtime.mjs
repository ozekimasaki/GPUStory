import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const DEFAULT_BASE = 'http://localhost:5174';

/** `--base <url>` > STORYCANVAS_URL > 既定値。 */
export function resolveBase(argv = process.argv, env = process.env) {
  const at = argv.indexOf('--base');
  return (at !== -1 ? argv[at + 1] : env.STORYCANVAS_URL) ?? DEFAULT_BASE;
}

/** コアの server 側ツールが使う I/O。MCP と CLI が同じ実装を共有する。 */
export function createServerCaps({ base, repoDir, timeoutMs = 12000 } = {}) {
  const API = `${String(base).replace(/\/$/, '')}/__storycanvas/agent`;

  const http = async (path, init) => {
    const r = await fetch(API + path, init);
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
      throw new Error(`dev server rejected the request (${q.status})${detail}`);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await fetch(`${API}/results/${req.id}`, { signal: ctrl.signal });
      if (r.status === 404) throw new Error('page not connected (dev server + tab required)');
      if (!r.ok) throw new Error(`result ${r.status}`);
      return await r.json();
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
      throw new Error(`capabilities unavailable (${r.status})${detail}`);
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
      // ページ側ツールが失敗しても result は返るので、その文言をそのまま伝える。
      if (r.result) return r.result;
      return { ok: false, text: r.error ?? 'page error' };
    },
  };
}
