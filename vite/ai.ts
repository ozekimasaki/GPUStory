import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, type Plugin, type ViteDevServer } from 'vite';
import type { IncomingMessage } from 'node:http';

interface AiConfig {
  baseUrl: string | null;
  model: string | null;
  apiKey: string | null;
  configured: boolean;
  mock: boolean;
}

interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const MAX_BODY = 4 * 1024 * 1024;
const MAX_CODE = 200 * 1024;
const STORY_ROOT = 'src/stories';
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9_./-]*\.(story|stories)\.tsx$/;
const UPSTREAM_TIMEOUT_MS = 60_000;

const pick = (...values: (string | undefined)[]): string | null => {
  for (const v of values) if (v && v.trim()) return v.trim();
  return null;
};

const isLocal = (base: string): boolean => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(base);

/** 資格情報が URL に混ざっていた場合に備えて、報告用には userinfo を落とす。 */
const publicUrl = (base: string | null): string | null => {
  if (!base) return null;
  try {
    const u = new URL(base);
    u.username = '';
    u.password = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return base;
  }
};

const endpointOf = (base: string): string =>
  base.endsWith('/chat/completions') ? base : `${base.replace(/\/$/, '')}/chat/completions`;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function resolveStory(root: string, rel: string): string | null {
  if (!FILE_RE.test(rel) || rel.includes('..')) return null;
  const base = path.resolve(root, STORY_ROOT);
  const abs = path.resolve(base, rel);
  return abs.startsWith(base + path.sep) ? abs : null;
}

interface UpstreamMessage {
  role: 'assistant';
  content: string;
  tool_calls?: { id: string; name: string; arguments: string }[];
}

async function callUpstream(
  cfg: AiConfig,
  messages: unknown[],
  tools: ToolSpec[] | null,
): Promise<{ status: number; message?: UpstreamMessage; error?: string }> {
  const body: Record<string, unknown> = { model: cfg.model, messages, stream: false };
  if (tools && tools.length > 0) {
    body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    body.tool_choice = 'auto';
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  const r = await fetch(endpointOf(cfg.baseUrl as string), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const text = await r.text();
  if (!r.ok) return { status: r.status, error: text.slice(0, 600) };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: 502, error: 'upstream returned non-JSON' };
  }
  const choice = (json as { choices?: { message?: Record<string, unknown> }[] }).choices?.[0]?.message;
  if (!choice) return { status: 502, error: 'upstream response has no choices[0].message' };
  const rawCalls = Array.isArray(choice.tool_calls) ? (choice.tool_calls as Record<string, unknown>[]) : [];
  const toolCalls = rawCalls.map((c, i) => {
    const fn = (c.function ?? {}) as { name?: unknown; arguments?: unknown };
    return {
      id: typeof c.id === 'string' ? c.id : `call_${i}`,
      name: typeof fn.name === 'string' ? fn.name : '',
      arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {}),
    };
  });
  return {
    status: 200,
    message: {
      role: 'assistant',
      content: typeof choice.content === 'string' ? choice.content : '',
      ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
    },
  };
}

export function aiPlugin(opts: { storiesDir?: string } = {}): Plugin {
  const storiesName = opts.storiesDir ?? STORY_ROOT;
  let root = process.cwd();
  let cfg: AiConfig = { baseUrl: null, model: null, apiKey: null, configured: false, mock: true };

  return {
    name: 'storycanvas-ai',
    configResolved(config) {
      root = config.root;
      const env = loadEnv(config.mode, config.root, ['STORYCANVAS_AI_', 'OPENAI_']);
      const baseUrl = pick(env.STORYCANVAS_AI_BASE_URL, env.OPENAI_BASE_URL);
      const model = pick(env.STORYCANVAS_AI_MODEL, env.OPENAI_MODEL);
      const apiKey = pick(env.STORYCANVAS_AI_API_KEY, env.OPENAI_API_KEY);
      const configured = Boolean(baseUrl && model && (apiKey || (baseUrl && isLocal(baseUrl))));
      cfg = { baseUrl, model, apiKey, configured, mock: !configured };
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/__storycanvas/ai', (req, res, next) => {
        void (async () => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const head = url.pathname.split('/').filter(Boolean)[0] ?? '';
          const send = (code: number, body: unknown) => {
            res.statusCode = code;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(body));
          };
          try {
            if (head === 'status' && req.method === 'GET') {
              // API キーはブラウザへ返さない。
              return send(200, { configured: cfg.configured, mock: cfg.mock, model: cfg.model, baseUrl: publicUrl(cfg.baseUrl) });
            }

            if (head === 'chat' && req.method === 'POST') {
              if (!cfg.configured) return send(503, { error: 'AI is not configured (.env を確認してください)' });
              const body = (await readJson(req)) as { messages?: unknown[]; tools?: ToolSpec[] } | null;
              if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
                return send(400, { error: 'invalid chat body' });
              }
              const tools = Array.isArray(body.tools) ? body.tools : null;
              let out = await callUpstream(cfg, body.messages, tools);
              // tools 非対応のプロバイダは 400 を返すので、ツール無しで一度だけやり直す。
              if (out.status === 400 && tools && tools.length > 0) {
                out = await callUpstream(cfg, body.messages, null);
              }
              if (out.status !== 200 || !out.message) {
                return send(out.status >= 400 && out.status < 600 ? out.status : 502, { error: out.error ?? 'upstream error' });
              }
              return send(200, { message: out.message });
            }

            if (head === 'story') {
              if (req.method === 'GET') {
                const rel = url.searchParams.get('file') ?? '';
                const abs = resolveStory(root, rel);
                if (!abs || !fs.existsSync(abs)) return send(404, { error: 'not found' });
                return send(200, { ok: true, file: rel, code: fs.readFileSync(abs, 'utf8') });
              }
              if (req.method === 'POST') {
                const body = (await readJson(req)) as { file?: unknown; code?: unknown } | null;
                const rel = typeof body?.file === 'string' ? body.file : '';
                const code = typeof body?.code === 'string' ? body.code : '';
                const abs = resolveStory(root, rel);
                if (!abs) return send(400, { error: 'invalid file path' });
                if (!code || code.length > MAX_CODE) return send(400, { error: 'invalid code' });
                if (!/export\s+const\s+meta\b/.test(code)) return send(400, { error: 'code must export meta' });
                fs.mkdirSync(path.dirname(abs), { recursive: true });
                fs.writeFileSync(abs, code);
                // glob を取り直すため loader を無効化してから全体リロードする。
                const loaderId = path.resolve(root, storiesName, 'loader.ts');
                const mod = server.moduleGraph.getModuleById(loaderId);
                if (mod) server.moduleGraph.invalidateModule(mod);
                server.ws.send({ type: 'full-reload', path: '*' });
                return send(200, { ok: true, file: rel });
              }
              return next();
            }

            next();
          } catch (e) {
            send(500, { error: String(e) });
          }
        })();
      });
    },
  };
}
