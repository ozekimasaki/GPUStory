#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const baseArg = process.argv.indexOf('--base');
const BASE = (baseArg !== -1 ? process.argv[baseArg + 1] : process.env.STORYCANVAS_URL) ?? 'http://localhost:5174';
const API = `${BASE.replace(/\/$/, '')}/__storycanvas/agent`;

async function http(path, init) {
  const r = await fetch(API + path, init);
  if (r.status === 204) return { status: r.status, body: null };
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

const json = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

async function requestPage(req, timeoutMs = 12000) {
  const q = await http('/requests', json(req));
  if (q.status !== 200) throw new Error(`dev server unreachable (${q.status})`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/results/${req.id}`, { signal: ctrl.signal });
    if (r.status === 404) throw new Error('page not connected (dev server + tab required)');
    if (!r.ok) throw new Error(`result ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

async function freshView() {
  await requestPage({ id: randomUUID(), kind: 'view' });
  const cached = await http('/view');
  if (!cached.body) throw new Error('no view published');
  return cached.body;
}

function flatten(tree, out = []) {
  for (const n of tree ?? []) {
    out.push({ id: n.id, tag: n.tag, role: n.role, name: n.name, text: n.text, value: n.value, checked: n.checked, rect: n.rect });
    if (n.children) flatten(n.children, out);
  }
  return out;
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GH_CWD = process.env.STORYCANVAS_REPO_DIR ?? process.cwd();

/** gh を shell なしで実行する。トークンは扱わず、既存の gh 認証をそのまま使う。 */
function run(cmd, args, { input, timeout = 30000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: GH_CWD, stdio: ['pipe', 'pipe', 'pipe'] });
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
}

function parsePr(input) {
  const s = String(input ?? '').trim();
  const url = /^https?:\/\/[^/]+\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(s);
  if (url) return { repo: `${url[1]}/${url[2]}`, number: Number(url[3]) };
  const short = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/.exec(s);
  if (short) return { repo: short[1], number: Number(short[2]) };
  if (/^\d+$/.test(s)) return { repo: null, number: Number(s) };
  return { repo: null, number: null };
}

async function detectRepo() {
  const r = await run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
  const name = r.out.trim();
  return r.code === 0 && REPO_RE.test(name) ? name : null;
}

async function exportMarkdown() {
  const r = await http('/marks');
  const open = (r.body?.marks ?? []).filter((m) => !m.resolved);
  const lines = ['## StoryCanvas marks', ''];
  if (open.length === 0) lines.push('_no open marks_');
  for (const m of open) {
    lines.push(
      `- **${m.kind}** \`${m.targetId.slice(0, 12)}\`${m.toId ? ` → \`${m.toId.slice(0, 12)}\`` : ''}${m.text ? ` — ${m.text}` : ''} (${m.createdAt})`,
    );
  }
  return lines.join('\n');
}

const TOOLS = [
  {
    name: 'view',
    description: 'StoryCanvas の現在の要素ツリー（id・role・name・text・world rect）を取得する。mutation 後に自動で再公開された最新スナップショット。',
    inputSchema: {
      type: 'object',
      properties: {
        rect: {
          type: 'object',
          description: 'world 座標で絞り込む（省略時は全体）',
          properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
        },
      },
    },
  },
  {
    name: 'find',
    description: 'view を平坦化し、name/text の部分一致（大文字小文字無視）で要素を検索する。',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' }, limit: { type: 'number' } },
      required: ['query'],
    },
  },
  {
    name: 'capture',
    description: '要素 id または "view" の領域を PNG で撮影して画像コンテンツとして返す。',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' }, scale: { type: 'number' } },
      required: ['target'],
    },
  },
  {
    name: 'mark',
    description: 'キャンバスに注釈を置く（pin / note / connect）。.marks/marks.json に永続化し、リロード後も復元される。',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['pin', 'note', 'connect'] },
        target: { type: 'string', description: 'view の要素 id' },
        to: { type: 'string', description: 'connect の終点 id' },
        text: { type: 'string' },
      },
      required: ['kind', 'target'],
    },
  },
  {
    name: 'marks',
    description: '永続化済みの注釈一覧を返す。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'unmark',
    description: '注釈を削除する（メモリと .marks/marks.json の両方）。',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'resolve',
    description: '注釈の解決状態を切り替える（.marks/marks.json を更新し、開いているタブの描画も切り替える）。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, resolved: { type: 'boolean', description: '省略時は true' } },
      required: ['id'],
    },
  },
  {
    name: 'export',
    description: '未解決の注釈を markdown にまとめる。PR へ投稿するには pr_comment を使う。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pr_comment',
    description:
      'export の markdown（または body）を GitHub PR へコメント投稿する。投稿は gh CLI の既存認証経由で行い、トークンは扱わない。dryRun と失敗時は投稿せず下書きを返す。',
    inputSchema: {
      type: 'object',
      properties: {
        pr: { type: ['string', 'number'], description: 'PR 番号、owner/repo#123、または PR の URL' },
        repo: { type: 'string', description: 'owner/repo。省略時は URL から、無ければ gh repo view で推定' },
        body: { type: 'string', description: '投稿する本文。省略時は未解決の注釈の markdown' },
        dryRun: { type: 'boolean', description: 'true なら投稿せず、対象と下書きだけ返す' },
      },
      required: ['pr'],
    },
  },
];

function text(s) {
  return { content: [{ type: 'text', text: s }] };
}
function fail(e) {
  return { content: [{ type: 'text', text: String(e?.message ?? e) }], isError: true };
}

async function dispatch(name, args) {
  if (name === 'view') {
    const v = await freshView();
    let view = v.view;
    if (args?.rect) {
      const r = args.rect;
      const hit = (n) =>
        n.rect && n.rect.x < r.x + r.width && n.rect.x + n.rect.width > r.x && n.rect.y < r.y + r.height && n.rect.y + n.rect.height > r.y;
      const walk = (nodes) =>
        (nodes ?? [])
          .filter(hit)
          .map((n) => ({ ...n, children: n.children ? walk(n.children) : undefined }));
      view = walk(view);
    }
    return text(JSON.stringify({ updatedAt: v.updatedAt, canvas: v.canvas, view }));
  }
  if (name === 'find') {
    const v = await freshView();
    const q = String(args?.query ?? '').toLowerCase();
    const all = flatten(v.view);
    const hits = all
      .filter((n) => `${n.name ?? ''} ${n.text ?? ''}`.toLowerCase().includes(q))
      .slice(0, args?.limit ?? 20)
      .map((n) => ({ id: n.id, tag: n.tag, role: n.role, name: n.name, text: n.text, rect: n.rect }));
    return text(JSON.stringify({ query: args?.query, total: all.length, hits }));
  }
  if (name === 'capture') {
    const r = await requestPage({ id: randomUUID(), kind: 'capture', target: args.target, scale: args.scale ?? 1 });
    if (!r.ok) return fail(new Error(r.error ?? 'capture failed'));
    return {
      content: [
        { type: 'image', data: r.pngBase64, mimeType: 'image/png' },
        { type: 'text', text: JSON.stringify({ width: r.width, height: r.height }) },
      ],
    };
  }
  if (name === 'mark') {
    // リロード後は id が別になる可能性があるため、world rect を fallback として保存する
    const cached = await http('/view');
    const hit = flatten(cached.body?.view ?? []).find((n) => n.id === args.target);
    const mark = {
      id: randomUUID(),
      kind: args.kind,
      targetId: args.target,
      targetRect: hit?.rect,
      toId: args.to,
      text: args.text,
      createdAt: new Date().toISOString(),
    };
    const saved = await http('/marks', json({ mark }));
    if (saved.status !== 200) return fail(new Error(`save failed (${saved.status})`));
    const applied = await requestPage({ id: randomUUID(), kind: 'mark:add', mark });
    if (!applied.ok) return fail(new Error(applied.error ?? 'mark not applied (is the tab open?)'));
    return text(JSON.stringify({ id: mark.id, applied: true }));
  }
  if (name === 'marks') {
    const r = await http('/marks');
    return text(JSON.stringify(r.body));
  }
  if (name === 'unmark') {
    const del = await http(`/marks/${encodeURIComponent(args.id)}`, { method: 'DELETE' });
    if (del.status !== 200) return fail(new Error(`delete failed (${del.status})`));
    await requestPage({ id: randomUUID(), kind: 'mark:remove', markId: args.id }).catch(() => null);
    return text(JSON.stringify({ id: args.id, removed: true }));
  }
  if (name === 'resolve') {
    const resolved = args.resolved !== false;
    const id = String(args.id ?? '');
    const patched = await http(`/marks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ resolved }),
    });
    if (patched.status !== 200) return fail(new Error(`resolve failed (${patched.status})`));
    // タブ側の描画を切り替える（解決済みは描かない）。
    await requestPage({ id: randomUUID(), kind: 'mark:add', mark: patched.body.mark }).catch(() => null);
    return text(JSON.stringify({ id, resolved, applied: true }));
  }
  if (name === 'export') {
    return text(await exportMarkdown());
  }
  if (name === 'pr_comment') {
    const parsed = parsePr(args.pr);
    const repo = REPO_RE.test(String(args.repo ?? '')) ? String(args.repo) : (parsed.repo ?? (await detectRepo()));
    const number = parsed.number;
    const body = typeof args.body === 'string' && args.body.trim() ? args.body : await exportMarkdown();
    const target = repo && number ? `${repo}#${number}` : '未確定';
    const draft = (reason) =>
      text([`投稿しませんでした（${reason}）。`, `対象: ${target}`, '', '--- 下書き ---', '', body].join('\n'));
    if (!number) return draft('PR 番号を解釈できません');
    if (!repo) return draft('リポジトリを特定できません（repo 引数か gh repo view を確認）');
    if (args.dryRun === true) return draft('dryRun');
    const r = await run('gh', ['pr', 'comment', String(number), '--repo', repo, '--body-file', '-'], { input: body });
    if (r.code !== 0) return draft(`gh が失敗: ${(r.err || r.out).trim().slice(0, 400)}`);
    return text(JSON.stringify({ posted: true, repo, pr: number, url: r.out.trim() }));
  }
  return fail(new Error(`unknown tool: ${name}`));
}

const server = new Server({ name: 'storycanvas', version: '0.3.0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  try {
    return await dispatch(req.params.name, req.params.arguments ?? {});
  } catch (e) {
    return fail(e);
  }
});

await server.connect(new StdioServerTransport());
