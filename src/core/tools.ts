import type { AgentElement, Point, Rect } from '../canvas/adapter.ts';
import type { PluginContext } from '../plugins/types.ts';
import type { AgentRequest, AgentResult, AgentViewPayload, MarkRecord } from '../../vite/agent.ts';

export interface ToolSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: ToolSchema;
}

export interface Shot {
  pngBase64: string;
  width: number;
  height: number;
}

export interface ToolResult {
  ok: boolean;
  /** 機械可読な結果（MCP / CLI はこれを出力する）。 */
  text: string;
  /** 人が読む 1 行。AI のログとツール結果メッセージに使う。 */
  summary?: string;
  image?: Shot;
}

/** ページ側（ブラウザ）でしか実行できない操作。 */
export interface PageCaps {
  ctx: PluginContext;
  /** agent view を使うツール（view / find / capture / add_mark の target 解決）に必要。 */
  agent?: AgentCaps;
}

export interface AgentCaps {
  view(): AgentViewPayload;
  element(id: string): Element | null;
  capture(target: string, scale: number): Promise<Shot>;
}

export interface HttpResult {
  status: number;
  body: unknown;
}

export interface RunResult {
  code: number;
  out: string;
  err: string;
}

/** dev サーバー側（Node）で実行する操作。 */
export interface ServerCaps {
  get(path: string): Promise<HttpResult>;
  post(path: string, body: unknown): Promise<HttpResult>;
  patch(path: string, body: unknown): Promise<HttpResult>;
  del(path: string): Promise<HttpResult>;
  requestPage(req: AgentRequest, timeoutMs?: number): Promise<AgentResult>;
  /** shell を介さずに外部コマンドを起動する。 */
  run(cmd: string, args: string[], opts?: { input?: string; timeout?: number }): Promise<RunResult>;
  newId(): string;
}

interface ToolBase {
  name: string;
  description: string;
  parameters: ToolSchema;
  /** AI アシスタントに公開する操作か（読み取り系の view / find / capture は公開しない）。 */
  ai?: boolean;
}

export interface PageTool extends ToolBase {
  scope: 'page';
  run(args: Record<string, unknown>, caps: PageCaps): Promise<ToolResult> | ToolResult;
}

export interface ServerTool extends ToolBase {
  scope: 'server';
  run(args: Record<string, unknown>, caps: ServerCaps): Promise<ToolResult> | ToolResult;
}

export type ToolDef = PageTool | ServerTool;

export interface ToolEnv {
  page?: PageCaps;
  server?: ServerCaps;
  /** ページ側ツールを dev サーバー経由でタブへ転送する（Node 側の経路）。 */
  forward?(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

const done = (text: string, summary = text): ToolResult => ({ ok: true, text, summary });
const fail = (text: string): ToolResult => ({ ok: false, text });

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      const v: unknown = JSON.parse(raw || '{}');
      return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function clampInto(rect: Rect, bounds: Rect): Rect {
  const maxX = Math.max(bounds.x, bounds.x + bounds.width - rect.width);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height - rect.height);
  return { ...rect, x: Math.min(Math.max(rect.x, bounds.x), maxX), y: Math.min(Math.max(rect.y, bounds.y), maxY) };
}

function targetKey(ctx: PluginContext, args: Record<string, unknown>): string | null {
  return str(args.key) || ctx.selectionKey;
}

const NO_AGENT = 'この経路では agent view を使えません（dev サーバー + タブが必要）';

function flatten(tree: readonly AgentElement[], out: AgentElement[] = []): AgentElement[] {
  for (const n of tree) {
    out.push(n);
    if (n.children) flatten(n.children, out);
  }
  return out;
}

function hitRect(n: AgentElement, r: Rect): boolean {
  return n.rect.x < r.x + r.width && n.rect.x + n.rect.width > r.x && n.rect.y < r.y + r.height && n.rect.y + n.rect.height > r.y;
}

function withinRect(nodes: readonly AgentElement[], r: Rect): AgentElement[] {
  return nodes.filter((n) => hitRect(n, r)).map((n) => ({ ...n, children: n.children ? withinRect(n.children, r) : undefined }));
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function parsePr(input: unknown): { repo: string | null; number: number | null } {
  const s = String(input ?? '').trim();
  const url = /^https?:\/\/[^/]+\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(s);
  if (url) return { repo: `${url[1]}/${url[2]}`, number: Number(url[3]) };
  const short = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/.exec(s);
  if (short) return { repo: short[1], number: Number(short[2]) };
  if (/^\d+$/.test(s)) return { repo: null, number: Number(s) };
  return { repo: null, number: null };
}

async function detectRepo(caps: ServerCaps): Promise<string | null> {
  const r = await caps.run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
  const name = r.out.trim();
  return r.code === 0 && REPO_RE.test(name) ? name : null;
}

async function openMarks(caps: ServerCaps): Promise<MarkRecord[]> {
  const r = await caps.get('/marks');
  const marks = (r.body as { marks?: MarkRecord[] } | null)?.marks ?? [];
  return marks.filter((m) => !m.resolved);
}

async function exportMarkdown(caps: ServerCaps): Promise<string> {
  const open = await openMarks(caps);
  const lines = ['## StoryCanvas marks', ''];
  if (open.length === 0) lines.push('_no open marks_');
  for (const m of open) {
    lines.push(
      `- **${m.kind}** \`${m.targetId.slice(0, 12)}\`${m.toId ? ` → \`${m.toId.slice(0, 12)}\`` : ''}${m.text ? ` — ${m.text}` : ''} (${m.createdAt})`,
    );
  }
  return lines.join('\n');
}

function pageTool(def: PageTool): PageTool {
  return def;
}

function serverTool(def: ServerTool): ServerTool {
  return def;
}

/** すべての経路（MCP / CLI / ブラウザ AI）が共有する唯一のツール定義。 */
export const TOOLS: ToolDef[] = [
  pageTool({
    name: 'center_cell',
    description: '選択中（または key 指定）のセルをキャンバス全体の中央へ移動する。',
    parameters: { type: 'object', properties: { key: { type: 'string', description: 'インスタンスキー。省略時は選択中のセル' } } },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const key = targetKey(ctx, args);
      if (!key) return fail('セルが選択されていません');
      const rect = ctx.actions.getCellRect(key);
      if (!rect) return fail(`セル ${key} が見つかりません`);
      const bounds = ctx.layout.bounds;
      const next = {
        ...rect,
        x: Math.round(bounds.x + (bounds.width - rect.width) / 2),
        y: Math.round(bounds.y + (bounds.height - rect.height) / 2),
      };
      const clamped = clampInto(next, bounds);
      ctx.actions.moveCell(key, clamped);
      return done(`${key} を (${Math.round(clamped.x)}, ${Math.round(clamped.y)}) へ移動`);
    },
  }),
  pageTool({
    name: 'focus_cell',
    description: '選択中（または key 指定）のセルへカメラを寄せる。セルは動かさない。',
    parameters: { type: 'object', properties: { key: { type: 'string' } } },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const key = targetKey(ctx, args);
      if (!key) return fail('セルが選択されていません');
      if (!ctx.actions.getCellRect(key)) return fail(`セル ${key} が見つかりません`);
      ctx.actions.focusCell(key);
      return done(`${key} へカメラを寄せました`);
    },
  }),
  pageTool({
    name: 'move_cell',
    description: 'セルを dx/dy だけ動かす。キャンバス境界の内側にクランプする。',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string' }, dx: { type: 'number' }, dy: { type: 'number' } },
      required: ['dx', 'dy'],
    },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const key = targetKey(ctx, args);
      if (!key) return fail('セルが選択されていません');
      const rect = ctx.actions.getCellRect(key);
      if (!rect) return fail(`セル ${key} が見つかりません`);
      const clamped = clampInto({ ...rect, x: rect.x + num(args.dx, 0), y: rect.y + num(args.dy, 0) }, ctx.layout.bounds);
      ctx.actions.moveCell(key, clamped);
      return done(`${key} を (${Math.round(clamped.x)}, ${Math.round(clamped.y)}) へ移動`);
    },
  }),
  pageTool({
    name: 'add_instances',
    description: '既存ストーリーの variant を複製してセルを増やす。theme/width/locale/count を指定できる。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string' },
        variantId: { type: 'string' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        width: { type: 'number' },
        locale: { type: 'string' },
        count: { type: 'number', description: '1〜10' },
      },
    },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const inst = ctx.layout.instances.find((i) => i.key === ctx.selectionKey) ?? ctx.layout.instances[0];
      if (!inst) return fail('表示中のセルがありません');
      const count = Math.min(10, Math.max(1, Math.round(num(args.count, 2))));
      const added = ctx.actions.addExtraInstances({
        storyId: str(args.storyId) || inst.storyId,
        variantId: (str(args.variantId) || inst.variantId).split('#')[0],
        theme: args.theme === 'light' || args.theme === 'dark' ? args.theme : inst.theme,
        width: num(args.width, inst.width),
        locale: str(args.locale) || inst.locale,
        count,
      });
      if (added === 0) return fail('対象の story / variant が見つかりません');
      return done(`${added} セルを追加（${str(args.theme) || inst.theme}）`);
    },
  }),
  pageTool({
    name: 'add_mark',
    description:
      'キャンバスに注釈を置く（pin / note / connect）。.marks/marks.json に永続化し、リロード後も復元される。target 省略時は選択中の要素（無ければビュー中央）。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['pin', 'note', 'connect'] },
        target: { type: 'string', description: 'view の要素 id' },
        to: { type: 'string', description: 'connect の終点 id' },
        text: { type: 'string' },
      },
      required: ['kind'],
    },
    scope: 'page',
    ai: true,
    async run(args, caps) {
      const { ctx, agent } = caps;
      const kind = args.kind === 'note' || args.kind === 'connect' ? args.kind : 'pin';
      const targetId = str(args.target);
      const toId = str(args.to) || undefined;
      if (kind === 'connect' && (!targetId || !toId)) return fail('connect には target（始点）と to（終点）の要素 id が必要です');
      let target: Element | Point | null | undefined;
      if (targetId) {
        if (!agent) return fail(NO_AGENT);
        const el = agent.element(targetId);
        if (!el) return fail(`要素 ${targetId} が見つかりません`);
        target = el;
      }
      const mark = await ctx.actions.addMark({ kind, text: str(args.text) || undefined, toId, target });
      if (!mark) return fail('注釈を置けませんでした（対象が見つかりません）');
      return done(JSON.stringify({ id: mark.id, applied: true }), `注釈を追加: ${mark.kind} ${mark.id.slice(0, 8)}`);
    },
  }),
  pageTool({
    name: 'set_filter',
    description: '検索クエリとタグフィルタを設定する。',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
    },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      if (typeof args.query === 'string') ctx.actions.setQuery(args.query);
      if (Array.isArray(args.tags)) ctx.actions.setTags(args.tags.filter((t): t is string => typeof t === 'string'));
      return done(`フィルタ: q=${str(args.query)} tags=${JSON.stringify(args.tags ?? [])}`);
    },
  }),
  pageTool({
    name: 'describe_canvas',
    description: '現在の表示状態（件数・境界・選択・フィルタ・注釈数）を返す。読み取り専用。',
    parameters: { type: 'object', properties: {} },
    scope: 'page',
    ai: true,
    run(_args, caps) {
      const { ctx } = caps;
      const b = ctx.layout.bounds;
      return done(
        `instances=${ctx.layout.instances.length} bounds=${Math.round(b.width)}x${Math.round(b.height)} selection=${ctx.selectionKey ?? 'なし'} q=${ctx.query} marks=${ctx.marks.length}`,
      );
    },
  }),
  pageTool({
    name: 'view',
    description: 'StoryCanvas の現在の要素ツリー（id・role・name・text・world rect）を取得する。',
    parameters: {
      type: 'object',
      properties: {
        rect: {
          type: 'object',
          description: 'world 座標で絞り込む（省略時は全体）',
          properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
        },
      },
    },
    scope: 'page',
    run(args, caps) {
      if (!caps.agent) return fail(NO_AGENT);
      const payload = caps.agent.view();
      const r = args.rect;
      const view = r && typeof r === 'object' ? withinRect(payload.view as AgentElement[], r as Rect) : payload.view;
      return done(JSON.stringify({ updatedAt: payload.updatedAt, canvas: payload.canvas, view }), `view: ${payload.view.length} ノード`);
    },
  }),
  pageTool({
    name: 'find',
    description: 'view を平坦化し、name/text の部分一致（大文字小文字無視）で要素を検索する。',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' }, limit: { type: 'number' } },
      required: ['query'],
    },
    scope: 'page',
    run(args, caps) {
      if (!caps.agent) return fail(NO_AGENT);
      const payload = caps.agent.view();
      const q = str(args.query).toLowerCase();
      const all = flatten(payload.view as AgentElement[]);
      const hits = all
        .filter((n) => `${n.name ?? ''} ${n.text ?? ''}`.toLowerCase().includes(q))
        .slice(0, num(args.limit, 20))
        .map((n) => ({ id: n.id, tag: n.tag, role: n.role, name: n.name, text: n.text, rect: n.rect }));
      return done(JSON.stringify({ query: args.query, total: all.length, hits }), `find: ${hits.length} / ${all.length}`);
    },
  }),
  pageTool({
    name: 'capture',
    description: '要素 id または "view" の領域を PNG で撮影して画像コンテンツとして返す。',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string' }, scale: { type: 'number' } },
      required: ['target'],
    },
    scope: 'page',
    async run(args, caps) {
      if (!caps.agent) return fail(NO_AGENT);
      const target = str(args.target);
      if (!target) return fail('target が必要です');
      if (target !== 'view' && !caps.agent.element(target)) return fail(`要素 ${target} が見つかりません`);
      const shot = await caps.agent.capture(target, num(args.scale, 1));
      return {
        ok: true,
        text: JSON.stringify({ width: shot.width, height: shot.height }),
        summary: `撮影: ${shot.width}x${shot.height}`,
        image: shot,
      };
    },
  }),
  serverTool({
    name: 'marks',
    description: '永続化済みの注釈一覧を返す。',
    parameters: { type: 'object', properties: {} },
    scope: 'server',
    async run(_args, caps) {
      const r = await caps.get('/marks');
      return done(JSON.stringify(r.body), '注釈一覧');
    },
  }),
  serverTool({
    name: 'unmark',
    description: '注釈を削除する（メモリと .marks/marks.json の両方）。',
    parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    scope: 'server',
    async run(args, caps) {
      const id = str(args.id);
      if (!id) return fail('id が必要です');
      const del = await caps.del(`/marks/${encodeURIComponent(id)}`);
      if (del.status !== 200) return fail(`delete failed (${del.status})`);
      await caps.requestPage({ id: caps.newId(), kind: 'mark:remove', markId: id }).catch(() => null);
      return done(JSON.stringify({ id, removed: true }), `注釈を削除: ${id.slice(0, 8)}`);
    },
  }),
  serverTool({
    name: 'resolve',
    description: '注釈の解決状態を切り替える（.marks/marks.json を更新し、開いているタブの描画も切り替える）。',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' }, resolved: { type: 'boolean', description: '省略時は true' } },
      required: ['id'],
    },
    scope: 'server',
    async run(args, caps) {
      const id = str(args.id);
      if (!id) return fail('id が必要です');
      const resolved = args.resolved !== false;
      const patched = await caps.patch(`/marks/${encodeURIComponent(id)}`, { resolved });
      if (patched.status !== 200) return fail(`resolve failed (${patched.status})`);
      const mark = (patched.body as { mark?: MarkRecord } | null)?.mark;
      // タブ側の描画を切り替える（解決済みは描かない）。タブが無い場合は保存だけ成功させる。
      if (mark) await caps.requestPage({ id: caps.newId(), kind: 'mark:add', mark }).catch(() => null);
      return done(JSON.stringify({ id, resolved, applied: true }), `注釈を${resolved ? '解決' : '再オープン'}: ${id.slice(0, 8)}`);
    },
  }),
  serverTool({
    name: 'export',
    description: '未解決の注釈を markdown にまとめる。PR へ投稿するには pr_comment を使う。',
    parameters: { type: 'object', properties: {} },
    scope: 'server',
    async run(_args, caps) {
      return done(await exportMarkdown(caps));
    },
  }),
  serverTool({
    name: 'pr_comment',
    description:
      'export の markdown（または body）を GitHub PR へコメント投稿する。投稿は gh CLI の既存認証経由で行い、トークンは扱わない。dryRun と失敗時は投稿せず下書きを返す。',
    parameters: {
      type: 'object',
      properties: {
        pr: { type: ['string', 'number'], description: 'PR 番号、owner/repo#123、または PR の URL' },
        repo: { type: 'string', description: 'owner/repo。省略時は URL から、無ければ gh repo view で推定' },
        body: { type: 'string', description: '投稿する本文。省略時は未解決の注釈の markdown' },
        dryRun: { type: 'boolean', description: 'true なら投稿せず、対象と下書きだけ返す' },
      },
      required: ['pr'],
    },
    scope: 'server',
    async run(args, caps) {
      const parsed = parsePr(args.pr);
      const repoArg = str(args.repo);
      const repo = REPO_RE.test(repoArg) ? repoArg : (parsed.repo ?? (await detectRepo(caps)));
      const number = parsed.number;
      const body = typeof args.body === 'string' && args.body.trim() ? args.body : await exportMarkdown(caps);
      const target = repo && number ? `${repo}#${number}` : '未確定';
      const draft = (reason: string) =>
        done([`投稿しませんでした（${reason}）。`, `対象: ${target}`, '', '--- 下書き ---', '', body].join('\n'));
      if (!number) return draft('PR 番号を解釈できません');
      if (!repo) return draft('リポジトリを特定できません（repo 引数か gh repo view を確認）');
      if (args.dryRun === true) return draft('dryRun');
      const r = await caps.run('gh', ['pr', 'comment', String(number), '--repo', repo, '--body-file', '-'], { input: body });
      if (r.code !== 0) return draft(`gh が失敗: ${(r.err || r.out).trim().slice(0, 400)}`);
      return done(JSON.stringify({ posted: true, repo, pr: number, url: r.out.trim() }));
    },
  }),
];

/** 旧 MCP 名。定義は複製せず、add_mark へ解決する。 */
export const ALIASES: Record<string, string> = { mark: 'add_mark' };

export function toolByName(name: string): ToolDef | null {
  const canonical = ALIASES[name] ?? name;
  return TOOLS.find((t) => t.name === canonical) ?? null;
}

/** AI アシスタントに公開する操作ツール。 */
export function aiToolSpecs(): ToolSpec[] {
  return TOOLS.filter((t) => t.ai).map(({ name, description, parameters }) => ({ name, description, parameters }));
}

/** MCP / CLI が公開する全ツール（別名を含む）。 */
export function mcpToolSpecs(): ToolSpec[] {
  const specs = TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    const target = TOOLS.find((t) => t.name === canonical);
    if (target) specs.push({ name: alias, description: `${target.description}（${canonical} の別名）`, parameters: target.parameters });
  }
  return specs;
}

export async function dispatch(name: string, rawArgs: unknown, env: ToolEnv): Promise<ToolResult> {
  const def = toolByName(name);
  if (!def) return fail(`未知のツール: ${name}`);
  const args = parseArgs(rawArgs);
  try {
    if (def.scope === 'page') {
      if (env.page) return await def.run(args, env.page);
      if (env.forward) return await env.forward(def.name, args);
      return fail(NO_AGENT);
    }
    if (!env.server) return fail('サーバー側の実行環境がありません');
    return await def.run(args, env.server);
  } catch (e) {
    return fail(String(e instanceof Error ? e.message : e));
  }
}
