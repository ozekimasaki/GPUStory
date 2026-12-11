import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { IncomingMessage } from 'node:http';
import { ERROR_CODES, isErrorCode } from '../src/core/errors.ts';

export interface MarkRecord {
  id: string;
  kind: 'pin' | 'note' | 'connect';
  targetId: string;
  targetRect?: { x: number; y: number; width: number; height: number };
  /** 再読み込み後も同じセルへ解決するための安定キー。 */
  targetKey?: string;
  /** セルルートからの要素パス（子要素の index 列）。 */
  targetPath?: number[];
  toId?: string;
  text?: string;
  createdAt: string;
  resolved?: boolean;
}

export type AgentRequest =
  | { id: string; kind: 'tool'; name: string; arguments?: Record<string, unknown> }
  | { id: string; kind: 'mark:add'; mark: MarkRecord }
  | { id: string; kind: 'mark:remove'; markId: string }
  | { id: string; kind: 'eval'; code: string; timeoutMs?: number };

export interface AgentResult {
  id: string;
  ok: boolean;
  /** 失敗理由の安定コード（ToolResult / eval の code を転送する）。 */
  code?: string;
  /** `kind: 'tool'` の実行結果（ToolResult の JSON）。 */
  result?: unknown;
  pngBase64?: string;
  width?: number;
  height?: number;
  count?: number;
  /** `kind: 'eval'` の戻り値（JSON 文字列）。 */
  value?: string;
  logs?: unknown[];
  durationMs?: number;
  error?: string;
}

export interface AgentViewPayload {
  view: unknown[];
  canvas: { mode: string; nodes: number; zoom: number };
  updatedAt: number;
  /** ノード数またはサイズ上限で子孫を省略した。 */
  truncated?: boolean;
  nodeCount?: number;
}

const sane = (s: string) => /^[A-Za-z0-9_-]{8,64}$/.test(s);
const MAX_BODY = 8 * 1024 * 1024;
const MAX_EVAL_CODE = 64 * 1024;
const REQUEST_TTL_MS = 5000;
const LONGPOLL_MS = 10000;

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

export type KindRefusal = string | { message: string; code?: string };

export function agentPlugin(
  opts: { dir?: string; marksDir?: string; acceptKind?: (kind: string) => KindRefusal | null } = {},
): Plugin {
  const dirName = opts.dir ?? '.agent';
  const marksName = opts.marksDir ?? '.marks';
  let dir = path.resolve(process.cwd(), dirName);
  let marksDir = path.resolve(process.cwd(), marksName);
  const viewFile = () => path.join(dir, 'view.json');
  const marksFile = () => path.join(marksDir, 'marks.json');
  const queue: { req: AgentRequest; at: number }[] = [];
  const results = new Map<string, AgentResult>();

  const loadMarks = (): MarkRecord[] => {
    try {
      return JSON.parse(fs.readFileSync(marksFile(), 'utf8')) as MarkRecord[];
    } catch {
      return [];
    }
  };
  const loadView = (): AgentViewPayload | null => {
    try {
      return JSON.parse(fs.readFileSync(viewFile(), 'utf8')) as AgentViewPayload;
    } catch {
      return null;
    }
  };
  let marks: MarkRecord[] = [];
  let view: AgentViewPayload | null = null;

  const saveMarks = () => {
    fs.mkdirSync(marksDir, { recursive: true });
    fs.writeFileSync(marksFile(), JSON.stringify(marks, null, 2));
  };

  return {
    name: 'storycanvas-agent',
    configResolved(config) {
      dir = path.resolve(config.root, dirName);
      marksDir = path.resolve(config.root, marksName);
    },
    configureServer(server) {
      fs.mkdirSync(dir, { recursive: true });
      fs.mkdirSync(marksDir, { recursive: true });
      view = loadView();
      marks = loadMarks();

      server.middlewares.use('/__storycanvas/agent', (req, res, next) => {
        void (async () => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const parts = url.pathname.split('/').filter(Boolean);
          const send = (code: number, body?: unknown) => {
            res.statusCode = code;
            res.setHeader('content-type', 'application/json');
            res.end(body === undefined ? '' : JSON.stringify(body));
          };
          try {
            const head = parts[0] ?? '';
            const key = parts[1] ?? '';

            if (head === 'view') {
              if (req.method === 'GET') {
                if (!view) return send(204);
                return send(200, view);
              }
              if (req.method === 'POST') {
                const body = (await readJson(req)) as Partial<AgentViewPayload> | null;
                if (!body || !Array.isArray(body.view) || typeof body.updatedAt !== 'number' || !body.canvas) {
                  return send(400, { error: 'invalid view', code: ERROR_CODES.INVALID_BODY });
                }
                view = body as AgentViewPayload;
                fs.writeFileSync(viewFile(), JSON.stringify(view));
                return send(200, { ok: true, count: view.view.length });
              }
              return next();
            }

            if (head === 'marks') {
              if (req.method === 'GET') return send(200, { marks });
              if (req.method === 'POST') {
                const body = (await readJson(req)) as { mark?: MarkRecord; id?: string } | MarkRecord | null;
                const mark = body && 'mark' in body && body.mark ? body.mark : (body as MarkRecord | null);
                if (!mark || !sane(mark.id) || !['pin', 'note', 'connect'].includes(mark.kind) || typeof mark.targetId !== 'string') {
                  return send(400, { error: 'invalid mark', code: ERROR_CODES.INVALID_BODY });
                }
                marks = marks.filter((m) => m.id !== mark.id);
                marks.push(mark);
                saveMarks();
                return send(200, { ok: true, count: marks.length });
              }
              if (req.method === 'PATCH') {
                if (!sane(key)) return send(400, { error: 'invalid id', code: ERROR_CODES.INVALID_ARGUMENT });
                const at = marks.findIndex((m) => m.id === key);
                if (at < 0) return send(404, { error: 'not found', code: ERROR_CODES.NOT_FOUND });
                const body = (await readJson(req)) as { resolved?: unknown; text?: unknown } | null;
                if (!body) return send(400, { error: 'invalid body', code: ERROR_CODES.INVALID_BODY });
                const next: MarkRecord = { ...marks[at] };
                if (typeof body.resolved === 'boolean') next.resolved = body.resolved;
                if (typeof body.text === 'string') next.text = body.text;
                marks[at] = next;
                saveMarks();
                return send(200, { ok: true, mark: next });
              }
              if (req.method === 'DELETE') {
                if (key) {
                  if (!sane(key)) return send(400, { error: 'invalid id', code: ERROR_CODES.INVALID_ARGUMENT });
                  marks = marks.filter((m) => m.id !== key);
                } else {
                  marks = [];
                }
                saveMarks();
                return send(200, { ok: true, count: marks.length });
              }
              return next();
            }

            if (head === 'requests') {
              if (req.method === 'POST') {
                const body = (await readJson(req)) as AgentRequest | null;
                if (!body || !sane(body.id) || !['tool', 'mark:add', 'mark:remove', 'eval'].includes(body.kind)) {
                  return send(400, { error: 'invalid request', code: ERROR_CODES.INVALID_BODY });
                }
                if (body.kind === 'eval' && (typeof body.code !== 'string' || !body.code.trim() || body.code.length > MAX_EVAL_CODE)) {
                  return send(400, { error: 'invalid eval code', code: ERROR_CODES.INVALID_ARGUMENT });
                }
                const refused = opts.acceptKind?.(body.kind);
                if (refused) {
                  const message = typeof refused === 'string' ? refused : refused.message;
                  const code = typeof refused === 'string' ? ERROR_CODES.DISABLED : isErrorCode(refused.code) ? refused.code : ERROR_CODES.DISABLED;
                  return send(409, { error: message, code });
                }
                queue.push({ req: body, at: Date.now() });
                return send(200, { ok: true, queued: queue.length });
              }
              if (req.method === 'GET') {
                const now = Date.now();
                const live = queue.filter((q) => now - q.at <= REQUEST_TTL_MS);
                queue.length = 0;
                return send(200, { requests: live.map((q) => q.req) });
              }
              return next();
            }

            if (head === 'results' && key) {
              if (!sane(key)) return send(400, { error: 'invalid id', code: ERROR_CODES.INVALID_ARGUMENT });
              if (req.method === 'POST') {
                const body = (await readJson(req)) as AgentResult | null;
                if (!body || typeof body.ok !== 'boolean') return send(400, { error: 'invalid result', code: ERROR_CODES.INVALID_BODY });
                results.set(key, { ...body, id: key });
                return send(200, { ok: true });
              }
              if (req.method === 'GET') {
                const deadline = Date.now() + LONGPOLL_MS;
                while (Date.now() < deadline) {
                  const r = results.get(key);
                  if (r) {
                    results.delete(key);
                    return send(200, r);
                  }
                  await new Promise((r2) => setTimeout(r2, 100));
                }
                return send(404, { error: 'timeout', code: ERROR_CODES.TIMEOUT });
              }
              return next();
            }

            next();
          } catch (e) {
            send(400, { error: String(e), code: ERROR_CODES.INVALID_BODY });
          }
        })();
      });
    },
  };
}
