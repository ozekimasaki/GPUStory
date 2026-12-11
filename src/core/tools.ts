import type { AgentElement, Point, Rect } from '../canvas/adapter.ts';
import type { PluginContext } from '../plugins/types.ts';
import type { AgentRequest, AgentResult, AgentViewPayload, MarkRecord } from '../../vite/agent.ts';
import type { ExportFile, ExportModel } from '../export/types.ts';
import type { ExportFormatInfo } from '../export/index.ts';
import { ERROR_CODES, codeForStatus, errorCodeOf, isErrorCode } from './errors.ts';
import type { ErrorCode } from './errors.ts';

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
  /** 失敗理由の安定コード。テストは文言ではなくこれで判定する。 */
  code?: ErrorCode;
  image?: Shot;
}

/** ページ側（ブラウザ）でしか実行できない操作。 */
export interface PageCaps {
  ctx: PluginContext;
  /** agent view を使うツール（view / find / capture / add_mark の target 解決）に必要。 */
  agent?: AgentCaps;
  /** export_component 用。App が window.__scExport へ provider を登録したときだけ存在する。 */
  export?: ExportHook;
  /** eval_page 用。 */
  eval?: EvalCaps;
}

export interface ExportPersistResult {
  saved: number;
  notes: string[];
}

export interface ExportHook {
  build(storyId: string, mode?: 'auto' | 'live' | 'static'): ExportModel;
  formats(): ExportFormatInfo[];
  generate(model: ExportModel, formatId: string): ExportFile[];
  /** live の computed style をスナップショットとして保存する（ページ側の任意機能）。 */
  persist?(model: ExportModel): Promise<ExportPersistResult>;
  /** 有効な computed style スナップショットから exact static を復元する（任意）。 */
  staticSnapshot?(storyId: string): Promise<ExportModel | null>;
}

export interface EvalOutcome {
  ok: boolean;
  value?: string;
  logs?: unknown[];
  error?: string;
  /** 失敗理由の安定コード（timeout は E_TIMEOUT）。 */
  code?: string;
  durationMs?: number;
}

export interface EvalCaps {
  run(code: string, timeoutMs: number): Promise<EvalOutcome>;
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
  /** サーバーの能力（page が null ならタブ未接続）。未実装の環境では省略される。 */
  capabilities?(opts?: { refresh?: boolean }): Promise<{ page?: unknown } | null>;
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
const fail = (text: string, code?: ErrorCode): ToolResult => ({ ok: false, text, ...(code ? { code } : {}) });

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

/** ページ側ツールをサーバーから転送して呼ぶ（失敗は ToolResult として返す）。 */
function agentResultCode(r: AgentResult): ErrorCode | undefined {
  return isErrorCode(r.code) ? r.code : undefined;
}

async function pageCall(caps: ServerCaps, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  try {
    const r = await caps.requestPage({ id: caps.newId(), kind: 'tool', name, arguments: args });
    if (r.result) return r.result as ToolResult;
    return fail(r.error ?? 'page error', agentResultCode(r) ?? ERROR_CODES.PAGE_ERROR);
  } catch (e) {
    return fail(String(e instanceof Error ? e.message : e), errorCodeOf(e) ?? ERROR_CODES.PAGE_ERROR);
  }
}

function evalFail(out: { error?: string; code?: unknown }): ToolResult {
  const code = isErrorCode(out.code)
    ? out.code
    : /^timeout\b/i.test(out.error ?? '')
      ? ERROR_CODES.TIMEOUT
      : ERROR_CODES.EXECUTION_FAILED;
  return fail(JSON.stringify(out), code);
}

function httpFail(r: HttpResult): ToolResult {
  const body = r.body as { error?: unknown; code?: unknown } | null;
  const err = body?.error;
  const code = isErrorCode(body?.code) ? body.code : codeForStatus(r.status);
  return fail(typeof err === 'string' && err ? err : `dev server: HTTP ${r.status}`, code);
}

/** アダプタが返す相対パスを、区切りごとに許可文字だけへ正規化する。 */
function safeRelPath(input: string): string | null {
  const parts = input.replace(/\\/g, '/').split('/').filter((p) => p !== '' && p !== '.');
  if (parts.length === 0) return null;
  if (parts.some((p) => p === '..' || !/^[A-Za-z0-9._-]{1,120}$/.test(p))) return null;
  return parts.join('/');
}

const SAFE_SEGMENT = /^[A-Za-z0-9._-]{1,120}$/;

/** 生成ストーリーが registry に載るまで（HMR 反映）待つ。 */
async function waitForStory(caps: ServerCaps, storyId: string, waitMs: number): Promise<boolean> {
  const deadline = Date.now() + Math.max(0, waitMs);
  for (;;) {
    const r = await pageCall(caps, 'stories', { storyId, includeRendered: false });
    if (r.ok) {
      try {
        const parsed = JSON.parse(r.text) as { stories?: { id?: string }[] };
        if (parsed.stories?.some((s) => s.id === storyId)) return true;
      } catch {
        // 続けて再試行
      }
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** すべての経路（MCP / CLI / ブラウザ AI）が共有する唯一のツール定義。 */
const BASE_TOOLS: ToolDef[] = [
  pageTool({
    name: 'center_cell',
    description: '選択中（または key 指定）のセルをキャンバス全体の中央へ移動する。',
    parameters: { type: 'object', properties: { key: { type: 'string', description: 'インスタンスキー。省略時は選択中のセル' } } },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const key = targetKey(ctx, args);
      if (!key) return fail('セルが選択されていません', ERROR_CODES.INVALID_ARGUMENT);
      const rect = ctx.actions.getCellRect(key);
      if (!rect) return fail(`セル ${key} が見つかりません`, ERROR_CODES.ELEMENT_NOT_FOUND);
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
      if (!key) return fail('セルが選択されていません', ERROR_CODES.INVALID_ARGUMENT);
      if (!ctx.actions.getCellRect(key)) return fail(`セル ${key} が見つかりません`, ERROR_CODES.ELEMENT_NOT_FOUND);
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
      if (!key) return fail('セルが選択されていません', ERROR_CODES.INVALID_ARGUMENT);
      const rect = ctx.actions.getCellRect(key);
      if (!rect) return fail(`セル ${key} が見つかりません`, ERROR_CODES.ELEMENT_NOT_FOUND);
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
      const storyIdArg = str(args.storyId);
      const summary = storyIdArg ? ctx.stories.find((s) => s.id === storyIdArg) : undefined;
      if (storyIdArg && !summary) return fail(`story ${storyIdArg} が見つかりません`, ERROR_CODES.NOT_FOUND);
      const inst = ctx.layout.instances.find((i) => i.key === ctx.selectionKey) ?? ctx.layout.instances[0];
      // 空キャンバスでは storyId 指定があれば story の既定値から組み立てる（生成ストーリーの初期配置用）。
      if (!inst && !summary) return fail('表示中のセルがありません（storyId を指定してください）', ERROR_CODES.NOT_FOUND);
      const storyId = summary?.id ?? inst!.storyId;
      const variantId = (str(args.variantId) || inst?.variantId || summary?.variants[0]?.id || '').split('#')[0];
      if (!variantId) return fail('variantId を特定できません', ERROR_CODES.NOT_FOUND);
      const theme = args.theme === 'light' || args.theme === 'dark' ? args.theme : (inst?.theme ?? 'light');
      const width = num(args.width, inst?.width ?? summary?.widths?.[0] ?? 375);
      const locale = str(args.locale) || inst?.locale || summary?.locales?.[0] || 'ja';
      const count = Math.min(10, Math.max(1, Math.round(num(args.count, 2))));
      const added = ctx.actions.addExtraInstances({
        storyId,
        variantId,
        theme,
        width,
        locale,
        count,
      });
      if (added === 0) return fail('対象の story / variant が見つかりません', ERROR_CODES.NOT_FOUND);
      return done(`${added} セルを追加（${storyId} ${variantId} ${theme} ${width} ${locale}）`);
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
      if (kind === 'connect' && (!targetId || !toId)) return fail('connect には target（始点）と to（終点）の要素 id が必要です', ERROR_CODES.INVALID_ARGUMENT);
      let target: Element | Point | null | undefined;
      if (targetId) {
        if (!agent) return fail(NO_AGENT, ERROR_CODES.NO_PAGE);
        const el = agent.element(targetId);
        if (!el) return fail(`要素 ${targetId} が見つかりません`, ERROR_CODES.ELEMENT_NOT_FOUND);
        target = el;
      }
      const mark = await ctx.actions.addMark({ kind, text: str(args.text) || undefined, toId, target });
      if (!mark) return fail('注釈を置けませんでした（対象が見つかりません）', ERROR_CODES.ELEMENT_NOT_FOUND);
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
    description: 'StoryCanvas の現在の要素ツリー（id・role・name・text・world rect）を取得する。セル内は depth 8 まで。ノード 2000 件 / 512KB / text 120 文字で打ち切り、その場合は truncated:true と nodeCount を返す。',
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
      if (!caps.agent) return fail(NO_AGENT, ERROR_CODES.NO_PAGE);
      const payload = caps.agent.view();
      const r = args.rect;
      const view = r && typeof r === 'object' ? withinRect(payload.view as AgentElement[], r as Rect) : payload.view;
      return done(
        JSON.stringify({
          updatedAt: payload.updatedAt,
          canvas: payload.canvas,
          truncated: payload.truncated === true,
          nodeCount: payload.nodeCount ?? payload.view.length,
          view,
        }),
        `view: ${payload.view.length} ノード${payload.truncated ? '（省略あり）' : ''}`,
      );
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
      if (!caps.agent) return fail(NO_AGENT, ERROR_CODES.NO_PAGE);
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
      if (!caps.agent) return fail(NO_AGENT, ERROR_CODES.NO_PAGE);
      const target = str(args.target);
      if (!target) return fail('target が必要です', ERROR_CODES.INVALID_ARGUMENT);
      if (target !== 'view' && !caps.agent.element(target)) return fail(`要素 ${target} が見つかりません`, ERROR_CODES.ELEMENT_NOT_FOUND);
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
      if (!id) return fail('id が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const del = await caps.del(`/marks/${encodeURIComponent(id)}`);
      if (del.status !== 200) return fail(`delete failed (${del.status})`, codeForStatus(del.status));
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
      if (!id) return fail('id が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const resolved = args.resolved !== false;
      const patched = await caps.patch(`/marks/${encodeURIComponent(id)}`, { resolved });
      if (patched.status !== 200) return fail(`resolve failed (${patched.status})`, codeForStatus(patched.status));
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

/** Phase 13 で追加した作成・書き出し・eval。MCP の既存 16 specs の後ろへ並べる。 */
const AUTHORING_TOOLS: ToolDef[] = [
  pageTool({
    name: 'stories',
    description:
      '登録済みストーリーの一覧（id・variant・対応 theme/width/locale・高さ・キャンバス上の描画数）を返す。読み取り専用。storyId で 1 件に絞れる。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string', description: '指定時はその story だけ返す' },
        includeRendered: { type: 'boolean', description: 'false でキャンバス上の key 一覧を省略（既定 true）' },
      },
    },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const only = str(args.storyId);
      const includeRendered = args.includeRendered !== false;
      const rendered = new Map<string, string[]>();
      for (const inst of ctx.layout.instances) {
        const list = rendered.get(inst.storyId);
        if (list) list.push(inst.key);
        else rendered.set(inst.storyId, [inst.key]);
      }
      const list = ctx.stories.filter((s) => !only || s.id === only);
      const stories = list.map((s) => {
        const keys = rendered.get(s.id) ?? [];
        return {
          ...s,
          renderedCount: keys.length,
          ...(includeRendered ? { renderedKeys: keys } : {}),
        };
      });
      return done(
        JSON.stringify({ total: list.length, instances: ctx.layout.instances.length, stories }),
        `stories: ${list.length} 件 / セル ${ctx.layout.instances.length}`,
      );
    },
  }),
  pageTool({
    name: 'select_story',
    description: 'story（必要なら variant / theme / width / locale で絞り込み）に一致するキャンバスセルを選択する。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string' },
        variantId: { type: 'string', description: 'AI 追加セルは base の variantId で一致する' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        width: { type: 'number' },
        locale: { type: 'string' },
      },
      required: ['storyId'],
    },
    scope: 'page',
    ai: true,
    run(args, caps) {
      const { ctx } = caps;
      const storyId = str(args.storyId);
      if (!storyId) return fail('storyId が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const variantId = str(args.variantId);
      const theme = args.theme === 'light' || args.theme === 'dark' ? args.theme : '';
      const width = typeof args.width === 'number' ? args.width : null;
      const locale = str(args.locale);
      const keys = ctx.layout.instances
        .filter(
          (i) =>
            i.storyId === storyId &&
            (!variantId || i.variantId === variantId || i.variantId.startsWith(`${variantId}#`)) &&
            (!theme || i.theme === theme) &&
            (width === null || i.width === width) &&
            (!locale || i.locale === locale),
        )
        .map((i) => i.key);
      if (keys.length === 0) return fail(`${storyId} に一致するセルがありません`, ERROR_CODES.ELEMENT_NOT_FOUND);
      const selected = ctx.actions.selectKeys(keys);
      return done(JSON.stringify({ storyId, selected, keys }), `${selected} セルを選択`);
    },
  }),
  pageTool({
    name: 'export_component',
    description:
      'ストーリーをコンポーネントファイルに変換する（既定 react、all:true で全 10 形式）。mode:auto は描画済みセルがあれば live DOM、無ければ JSON spec / snapshot から static。mode:static は保存済み computed style スナップショットを優先し、無ければ JSON spec を使う。ファイル書き込みはしない。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string' },
        formatId: { type: 'string', description: '単一形式。省略時 react' },
        formats: { type: 'array', items: { type: 'string' } },
        all: { type: 'boolean', description: 'true なら登録済み全形式' },
        mode: {
          type: 'string',
          enum: ['auto', 'live', 'static'],
          description: '既定 auto。static は描画済み DOM を使わず、保存済み snapshot、無ければ JSON spec を使う',
        },
      },
      required: ['storyId'],
    },
    scope: 'page',
    ai: true,
    async run(args, caps) {
      const storyId = str(args.storyId);
      if (!storyId) return fail('storyId が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const mode = args.mode === 'live' || args.mode === 'static' ? args.mode : 'auto';
      const hook = caps.export;
      if (!hook) return fail('export は利用できません（ページの export provider が未登録です）', ERROR_CODES.DISABLED);
      let model: ExportModel;
      try {
        const snapshot = mode === 'static' && hook.staticSnapshot ? await hook.staticSnapshot(storyId) : null;
        model = snapshot ?? hook.build(storyId, mode);
      } catch (e) {
        const message = String(e instanceof Error ? e.message : e);
        return fail(`export model を構築できません: ${message}`, errorCodeOf(e) ?? ERROR_CODES.EXECUTION_FAILED);
      }
      const available = hook.formats();
      const known = new Set(available.map((f) => f.id));
      const requested = args.all === true
        ? available.map((f) => f.id)
        : Array.isArray(args.formats)
          ? args.formats.filter((v): v is string => typeof v === 'string')
          : [str(args.formatId, 'react')];
      const unknown = requested.filter((id) => !known.has(id));
      if (unknown.length > 0) return fail(`未登録の形式: ${unknown.join(', ')}（利用可能: ${available.map((f) => f.id).join(', ')}）`, ERROR_CODES.UNKNOWN_FORMAT);
      const output: { formatId: string; files: ExportFile[] }[] = [];
      let bytes = 0;
      try {
        for (const id of requested) {
          const files = hook.generate(model, id);
          bytes += files.reduce((a, f) => a + f.content.length, 0);
          output.push({ formatId: id, files });
        }
      } catch (e) {
        return fail(`export 生成に失敗: ${String(e instanceof Error ? e.message : e)}`, ERROR_CODES.EXECUTION_FAILED);
      }
      if (bytes > 4 * 1024 * 1024) return fail(`出力が大きすぎます（${bytes} 文字）。形式を絞ってください`, ERROR_CODES.TOO_LARGE);
      const notes = [...model.notes];
      if (hook.persist) {
        try {
          const persisted = await hook.persist(model);
          notes.push(...persisted.notes);
        } catch (e) {
          notes.push(`snapshot: 保存できませんでした（${String(e instanceof Error ? e.message : e)}）`);
        }
      }
      return done(
        JSON.stringify({
          storyId: model.storyId,
          componentName: model.componentName,
          mode: model.mode ?? 'live',
          formats: available,
          notes,
          output,
        }),
        `export: ${requested.join(',')}（${output.reduce((a, o) => a + o.files.length, 0)} ファイル, ${model.mode ?? 'live'}）`,
      );
    },
  }),
  pageTool({
    name: 'eval_page',
    description:
      'sandbox iframe（allow-scripts のみ・opaque origin）で任意の JS を AsyncFunction として実行する。親ページの DOM / localStorage / cookie には触れず、network も CSP で遮断。timeout 時は iframe を破棄する（既定の dom モードは iframe と同じメインスレッドを塞ぐため、STORYCANVAS_EVAL_PAGE_MODE=worker で Blob Worker 実行に切り替えると CPU を占有しない）。STORYCANVAS_ALLOW_EVAL_PAGE=1 と接続中ページの対応が必要。',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'AsyncFunction の本体。return した値が JSON で返る' },
        timeoutMs: { type: 'number', description: '100〜30000（既定 5000）' },
      },
      required: ['code'],
    },
    scope: 'page',
    ai: true,
    async run(args, caps) {
      const code = str(args.code);
      if (!code) return fail('code が必要です', ERROR_CODES.INVALID_ARGUMENT);
      if (!caps.eval) return fail('eval_page は利用できません（ページが eval に対応していません）', ERROR_CODES.DISABLED);
      const timeout = Math.min(30000, Math.max(100, Math.round(num(args.timeoutMs, 5000))));
      const out = await caps.eval.run(code, timeout);
      return out.ok ? done(JSON.stringify(out), 'eval_page: ok') : evalFail(out);
    },
  }),
  serverTool({
    name: 'capabilities',
    description: 'dev サーバーの能力（フラグ・書込ルート・export 先・接続ページの対応 kind）を返す。読み取り専用。',
    parameters: { type: 'object', properties: {} },
    scope: 'server',
    ai: true,
    async run(_args, caps) {
      const r = await caps.get('/capabilities');
      if (r.status !== 200) return httpFail(r);
      const body = r.body as { server?: Record<string, unknown>; page?: { kinds?: string[] } | null } | null;
      const on = Object.entries(body?.server ?? {})
        .filter(([, v]) => v === true)
        .map(([k]) => k);
      const pageKinds = body?.page?.kinds ?? [];
      return done(
        JSON.stringify(r.body),
        `capabilities: server=${on.join(',') || 'none'} page=${pageKinds.join(',') || '未接続'}`,
      );
    },
  }),
  serverTool({
    name: 'create_story',
    description:
      'ストーリーを新規作成する（既定は JSON spec + 汎用レンダラ、tsx は STORYCANVAS_ALLOW_SCAFFOLD=1 と ALLOW_CODE_GEN=1 が必要）。既定 dryRun。書込後は HMR 反映を待ち、mount:true でキャンバスへ配置する。',
    parameters: {
      type: 'object',
      properties: {
        spec: { type: 'object', description: 'StorySpecInput（id は gen- 始まり、variants[].markup は許可タグのみ）' },
        mode: { type: 'string', enum: ['json', 'tsx'], description: '既定 json' },
        overwrite: { type: 'boolean' },
        dryRun: { type: 'boolean', description: '既定 true。false のときだけ書き込む' },
        reload: { type: 'boolean', description: '書込後に full reload する（既定 true）' },
        waitMs: { type: 'number', description: '反映待ちの上限（既定 2500、最大 15000）' },
        mount: { type: 'boolean', description: '反映後に最初の variant をキャンバスへ追加する' },
        mountCount: { type: 'number', description: 'mount 時のセル数（1〜10）' },
      },
      required: ['spec'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const spec = args.spec;
      if (!spec || typeof spec !== 'object') return fail('spec（object）が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const mode = args.mode === 'tsx' ? 'tsx' : 'json';
      const dryRun = args.dryRun !== false;
      const r = await caps.post('/scaffold/story', {
        spec,
        mode,
        overwrite: args.overwrite === true,
        dryRun,
        reload: args.reload !== false,
      });
      if (r.status !== 200) return httpFail(r);
      const body = r.body as { storyId?: string; path?: string } | null;
      if (dryRun) return done(JSON.stringify(body), 'create_story: dryRun（書き込みなし）');
      const storyId = typeof body?.storyId === 'string' ? body.storyId : '';
      const waitMs = Math.min(15000, Math.max(0, Math.round(num(args.waitMs, 2500))));
      const registered = storyId && waitMs > 0 ? await waitForStory(caps, storyId, waitMs) : false;
      let mounted = 0;
      let mountError: string | undefined;
      if (args.mount === true && registered) {
        const variant = (spec as { variants?: { id?: string }[] }).variants?.[0]?.id;
        const count = Math.min(10, Math.max(1, Math.round(num(args.mountCount, 1))));
        const placed = await pageCall(caps, 'add_instances', { storyId, variantId: variant, count });
        if (placed.ok) mounted = count;
        else mountError = placed.text;
      }
      return done(
        JSON.stringify({ ...body, registered, mounted, ...(mountError ? { mountError } : {}) }),
        `create_story: ${body?.path ?? storyId}${registered ? '（反映済み）' : '（反映待ち）'}`,
      );
    },
  }),
  serverTool({
    name: 'add_story_variant',
    description:
      '既存の生成ストーリーへ variant を追加する。JSON は spec を検証して再生成、tsx はマーカー間に挿入し構文チェックする。既定 dryRun。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string' },
        variant: { type: 'object', description: 'StoryVariantInput（tsx では markup 必須）' },
        dryRun: { type: 'boolean', description: '既定 true' },
        reload: { type: 'boolean', description: '既定 true' },
      },
      required: ['storyId', 'variant'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const storyId = str(args.storyId);
      const variant = args.variant;
      if (!storyId) return fail('storyId が必要です', ERROR_CODES.INVALID_ARGUMENT);
      if (!variant || typeof variant !== 'object') return fail('variant（object）が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const dryRun = args.dryRun !== false;
      const r = await caps.post('/scaffold/variant', {
        storyId,
        variant,
        dryRun,
        reload: args.reload !== false,
      });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify(r.body), `add_story_variant: ${storyId}${dryRun ? '（dryRun）' : ''}`);
    },
  }),
  serverTool({
    name: 'create_component',
    description:
      'React コンポーネントを生成する（STORYCANVAS_ALLOW_WRITE=1 + ALLOW_SCAFFOLD=1 + ALLOW_CODE_GEN=1）。許可 import と静的 JSX のみ。既定 dryRun。',
    parameters: {
      type: 'object',
      properties: {
        spec: { type: 'object', description: 'ComponentSpecInput（name は PascalCase）' },
        overwrite: { type: 'boolean' },
        dryRun: { type: 'boolean', description: '既定 true' },
        reload: { type: 'boolean', description: '既定 true' },
      },
      required: ['spec'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const spec = args.spec;
      if (!spec || typeof spec !== 'object') return fail('spec（object）が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const dryRun = args.dryRun !== false;
      const r = await caps.post('/scaffold/component', {
        spec,
        overwrite: args.overwrite === true,
        dryRun,
        reload: args.reload !== false,
      });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify(r.body), 'create_component: ok');
    },
  }),
  serverTool({
    name: 'edit_generated_file',
    description:
      '生成済みファイル（generated ディレクトリ配下の @generated 付き）の内容を置き換える。全書換のみ。既定 dryRun。危険操作のため既定 off。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'プロジェクト相対パス' },
        content: { type: 'string' },
        encoding: { type: 'string', enum: ['utf8', 'base64'], description: '既定 utf8' },
        dryRun: { type: 'boolean', description: '既定 true' },
      },
      required: ['path', 'content'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const path = str(args.path);
      if (!path) return fail('path が必要です', ERROR_CODES.INVALID_ARGUMENT);
      if (typeof args.content !== 'string') return fail('content（string）が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const r = await caps.post('/files/write', {
        path,
        content: args.content,
        encoding: args.encoding === 'base64' ? 'base64' : 'utf8',
        overwrite: true,
        requireGenerated: true,
        dryRun: args.dryRun !== false,
      });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify(r.body), `edit_generated_file: ${path}`);
    },
  }),
  serverTool({
    name: 'export_to_files',
    description:
      'export_component の結果をプロジェクト内（既定 out/exports/<story>/<format>/）へ書き出す。書込許可が必要。既定 overwrite:false。mode:auto/static はページが無くても保存済み snapshot、無ければ JSON spec から生成する。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string' },
        formatId: { type: 'string' },
        formats: { type: 'array', items: { type: 'string' } },
        all: { type: 'boolean' },
        mode: {
          type: 'string',
          enum: ['auto', 'live', 'static'],
          description: '既定 auto。ページ未接続時は static（JSON spec の story のみ）',
        },
        outDir: { type: 'string', description: '書き出し先ディレクトリ（許可ルート配下）' },
        overwrite: { type: 'boolean', description: '既定 false' },
      },
      required: ['storyId'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const storyId = str(args.storyId);
      if (!storyId) return fail('storyId が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const startedAt = Date.now();
      const mode = args.mode === 'live' || args.mode === 'static' ? args.mode : 'auto';
      const requested = {
        storyId,
        mode,
        ...(args.all === true ? { all: true } : {}),
        ...(Array.isArray(args.formats) ? { formats: args.formats } : {}),
        ...(typeof args.formatId === 'string' ? { formatId: args.formatId } : {}),
      };
      type ExportPageResult = { mode?: string; notes?: string[]; output?: { formatId: string; files: ExportFile[] }[] };
      const fromServer = async (): Promise<{ body?: ExportPageResult; error?: ToolResult }> => {
        const r = await caps.post('/export/static', requested);
        if (r.status === 200 && r.body && typeof r.body === 'object') return { body: r.body as ExportPageResult };
        // 404/400/413/422 は server 側で確定した失敗。ページ転送で上書きしない。
        if ([400, 404, 413, 422].includes(r.status)) return { error: httpFail(r) };
        return {};
      };
      let parsed: ExportPageResult | null = null;
      let source: 'page' | 'server' = 'page';
      let pageDecision: 'live' | 'none' | 'timeout' = 'none';
      // ページが繋がっていなければ、静的モードは server 側（JSON spec）で生成する。
      // 能力は 5 秒キャッシュを迂回して取り、閉じたタブを「まだ live」と誤認しない。
      const info = caps.capabilities ? await caps.capabilities({ refresh: true }).catch(() => null) : null;
      if (info?.page) pageDecision = 'live';
      if (mode !== 'live' && !info?.page) {
        const server = await fromServer();
        if (server.error) return server.error;
        parsed = server.body ?? null;
        if (parsed) source = 'server';
      }
      if (!parsed) {
        const page = await pageCall(caps, 'export_component', requested);
        const recoverable =
          page.code === ERROR_CODES.NO_PAGE || page.code === ERROR_CODES.TIMEOUT || page.code === ERROR_CODES.PAGE_ERROR;
        if (!page.ok) pageDecision = page.code === ERROR_CODES.TIMEOUT ? 'timeout' : 'none';
        if (!page.ok && mode !== 'live' && recoverable) {
          const server = await fromServer();
          if (server.error) return server.error;
          parsed = server.body ?? null;
          if (parsed) source = 'server';
          else return page;
        } else if (!page.ok) return page;
        if (!parsed) {
          try {
            parsed = JSON.parse(page.text) as ExportPageResult;
          } catch {
            return fail('export_component の出力を解釈できません', ERROR_CODES.PAGE_ERROR);
          }
        }
      }
      let base = str(args.outDir);
      if (!base) {
        const cap = await caps.get('/capabilities');
        const dir = (cap.body as { server?: { exportDir?: unknown } } | null)?.server?.exportDir;
        base = typeof dir === 'string' && dir ? dir : 'out/exports';
      }
      const storyRel = safeRelPath(storyId);
      if (!storyRel) return fail(`storyId をパスに使えません: ${storyId}`, ERROR_CODES.INVALID_ARGUMENT);
      const root = `${base.replace(/\/+$/, '')}/${storyRel}`;
      const written: { formatId: string; path: string; bytes: number }[] = [];
      for (const out of parsed.output ?? []) {
        if (!SAFE_SEGMENT.test(out.formatId)) return fail(`formatId をパスに使えません: ${out.formatId}`, ERROR_CODES.INVALID_ARGUMENT);
        for (const file of out.files) {
          const rel = safeRelPath(file.path);
          if (!rel) return fail(`出力パスが不正です: ${file.path}`, ERROR_CODES.INVALID_ARGUMENT);
          const path = `${root}/${out.formatId}/${rel}`;
          const r = await caps.post('/files/write', {
            path,
            content: file.content,
            encoding: 'utf8',
            overwrite: args.overwrite === true,
          });
          if (r.status !== 200) return httpFail(r);
          written.push({ formatId: out.formatId, path, bytes: file.content.length });
        }
      }
      return done(
        JSON.stringify({
          storyId,
          outDir: root,
          mode: parsed.mode ?? 'live',
          source,
          pageDecision,
          elapsedMs: Date.now() - startedAt,
          notes: parsed.notes ?? [],
          files: written,
        }),
        `export_to_files: ${written.length} ファイル → ${root}（${parsed.mode ?? 'live'}${source === 'server' ? ', server' : ''}）`,
      );
    },
  }),
  serverTool({
    name: 'capture_to_file',
    description: 'capture と同じ PNG を作り、プロジェクト内へファイル保存する。既定は out/captures/。書込許可が必要。',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: '要素 id または "view"' },
        scale: { type: 'number' },
        out: { type: 'string', description: 'ファイルパス（既定 out/captures/<target>-<timestamp>.png）' },
        overwrite: { type: 'boolean', description: '既定 false' },
      },
      required: ['target'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const target = str(args.target);
      if (!target) return fail('target が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const page = await pageCall(caps, 'capture', { target, scale: num(args.scale, 1) });
      if (!page.ok) return page;
      if (!page.image) return fail('capture に画像が含まれていません', ERROR_CODES.EXECUTION_FAILED);
      const safeTarget = SAFE_SEGMENT.test(target) ? target : 'element';
      const path = str(args.out) || `out/captures/${safeTarget}-${Date.now()}.png`;
      const r = await caps.post('/files/write', {
        path,
        content: page.image.pngBase64,
        encoding: 'base64',
        overwrite: args.overwrite === true,
      });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify({ ...(r.body as object), width: page.image.width, height: page.image.height }), `保存: ${path}`);
    },
  }),
  serverTool({
    name: 'write_file',
    description:
      '許可ルート（既定 src/stories/generated, src/components/generated, out）配下へファイルを書く。STORYCANVAS_ALLOW_WRITE=1 が必要。シンボリックリンク・.. は拒否。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'プロジェクト相対パス（拡張子必須）' },
        content: { type: 'string' },
        encoding: { type: 'string', enum: ['utf8', 'base64'], description: '既定 utf8' },
        overwrite: { type: 'boolean', description: '既定 false' },
      },
      required: ['path', 'content'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const path = str(args.path);
      if (!path) return fail('path が必要です', ERROR_CODES.INVALID_ARGUMENT);
      if (typeof args.content !== 'string') return fail('content（string）が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const r = await caps.post('/files/write', {
        path,
        content: args.content,
        encoding: args.encoding === 'base64' ? 'base64' : 'utf8',
        overwrite: args.overwrite === true,
      });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify(r.body), `write_file: ${path}`);
    },
  }),
  serverTool({
    name: 'eval_node',
    description:
      '使い捨ての子プロセス + vm で Node JS を実行し、timeout は SIGKILL で打ち切る。生の require / process / fetch は存在せず、allow で許可した capability API だけ注入する（fs=readText/readDir/stat/exists の読み取り専用、net=allowlist の fetch、os=情報取得、process=限定情報。128MB / 既定 5 秒 / 子プロセス 1 本ずつ直列）。child は廃止され E_DISABLED。vm はセキュリティ境界ではない。STORYCANVAS_ALLOW_EVAL_NODE=1 が必要。',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'AsyncFunction の本体。return の値が JSON で返る' },
        timeoutMs: { type: 'number', description: '1000〜30000（既定 5000）' },
        allow: {
          type: 'array',
          items: { type: 'string', enum: ['fs', 'net', 'child', 'os', 'process'] },
          description: '許可する機能。fs=読み取り専用ファイル, net=allowlist の fetch, os=OS 情報, process=限定 process（child は廃止）',
        },
      },
      required: ['code'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const code = str(args.code);
      if (!code) return fail('code が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const timeoutMs = Math.min(30000, Math.max(1000, Math.round(num(args.timeoutMs, 5000))));
      const allow = Array.isArray(args.allow)
        ? args.allow.filter((a): a is string => typeof a === 'string' && ['fs', 'net', 'child', 'os', 'process'].includes(a))
        : [];
      const r = await caps.post('/eval', { code, timeoutMs, allow });
      if (r.status !== 200) return httpFail(r);
      const body = r.body as { ok?: boolean; error?: string; code?: unknown } | null;
      return body?.ok === false ? evalFail(body) : done(JSON.stringify(body), 'eval_node: ok');
    },
  }),
  serverTool({
    name: 'delete_story',
    description:
      '生成 story（gen- で始まる JSON/TSX）をファイルごと削除する。STORYCANVAS_ALLOW_WRITE=1 が必要。既定 dryRun:true。手書き story は対象外。',
    parameters: {
      type: 'object',
      properties: {
        storyId: { type: 'string', description: 'gen- で始まる生成 story の id' },
        dryRun: { type: 'boolean', description: '既定 true（対象ファイルの確認だけ）' },
        reload: { type: 'boolean', description: '削除後に full reload する（既定 true）' },
      },
      required: ['storyId'],
    },
    scope: 'server',
    ai: true,
    async run(args, caps) {
      const storyId = str(args.storyId);
      if (!storyId) return fail('storyId が必要です', ERROR_CODES.INVALID_ARGUMENT);
      const dryRun = args.dryRun !== false;
      const r = await caps.post('/scaffold/delete', { storyId, dryRun, reload: args.reload !== false });
      if (r.status !== 200) return httpFail(r);
      return done(JSON.stringify(r.body), `delete_story: ${storyId}（${dryRun ? 'dry-run' : '削除'}）`);
    },
  }),
];

/** 全ツール（AI / MCP / CLI の共通）。 */
export const TOOLS: ToolDef[] = [...BASE_TOOLS, ...AUTHORING_TOOLS];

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

/** MCP / CLI が公開する全ツール（別名を含む）。既存 specs の順序を保ち、追加分を末尾へ置く。 */
export function mcpToolSpecs(): ToolSpec[] {
  const pick = (list: ToolDef[]): ToolSpec[] =>
    list.map(({ name, description, parameters }) => ({ name, description, parameters }));
  const specs = pick(BASE_TOOLS);
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    const target = TOOLS.find((t) => t.name === canonical);
    if (target) specs.push({ name: alias, description: `${target.description}（${canonical} の別名）`, parameters: target.parameters });
  }
  specs.push(...pick(AUTHORING_TOOLS));
  return specs;
}

export async function dispatch(name: string, rawArgs: unknown, env: ToolEnv): Promise<ToolResult> {
  const def = toolByName(name);
  if (!def) return fail(`未知のツール: ${name}`, ERROR_CODES.UNKNOWN_TOOL);
  const args = parseArgs(rawArgs);
  try {
    if (def.scope === 'page') {
      if (env.page) return await def.run(args, env.page);
      if (env.forward) return await env.forward(def.name, args);
      return fail(NO_AGENT, ERROR_CODES.NO_PAGE);
    }
    if (!env.server) return fail('サーバー側の実行環境がありません', ERROR_CODES.INTERNAL);
    return await def.run(args, env.server);
  } catch (e) {
    return fail(String(e instanceof Error ? e.message : e), errorCodeOf(e) ?? ERROR_CODES.INTERNAL);
  }
}
