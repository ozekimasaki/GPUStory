import type { Rect } from '../canvas/adapter';
import type { PluginContext } from '../plugins/types';
import { slugify, storyFileName, templateStoryCode } from './story';

export interface AiToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const AI_TOOLS: AiToolSpec[] = [
  {
    name: 'center_cell',
    description: '選択中（または key 指定）のセルをキャンバス全体の中央へ移動する。',
    parameters: { type: 'object', properties: { key: { type: 'string', description: 'インスタンスキー。省略時は選択中のセル' } } },
  },
  {
    name: 'focus_cell',
    description: '選択中（または key 指定）のセルへカメラを寄せる。セルは動かさない。',
    parameters: { type: 'object', properties: { key: { type: 'string' } } },
  },
  {
    name: 'move_cell',
    description: 'セルを dx/dy だけ動かす。キャンバス境界の内側にクランプする。',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string' }, dx: { type: 'number' }, dy: { type: 'number' } },
      required: ['dx', 'dy'],
    },
  },
  {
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
  },
  {
    name: 'generate_story',
    description:
      '新しい story ファイル（src/stories/generated/*.story.tsx）を書いてキャンバスに追加する。code には完全な .story.tsx のソースを渡す。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        file: { type: 'string', description: 'src/stories からの相対パス。省略時は title から生成' },
        code: { type: 'string', description: '書き込む .story.tsx の全文' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_mark',
    description: '選択中の要素（無ければビュー中央）に注釈を置く。',
    parameters: {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['pin', 'note', 'connect'] }, text: { type: 'string' } },
    },
  },
  {
    name: 'set_filter',
    description: '検索クエリとタグフィルタを設定する。',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
    },
  },
  {
    name: 'describe_canvas',
    description: '現在の表示状態（件数・境界・選択・フィルタ・注釈数）を返す。読み取り専用。',
    parameters: { type: 'object', properties: {} },
  },
];

export interface ToolOutcome {
  ok: boolean;
  summary: string;
}

function parse(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw || '{}');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function clampInto(rect: Rect, bounds: Rect): Rect {
  const maxX = Math.max(bounds.x, bounds.x + bounds.width - rect.width);
  const maxY = Math.max(bounds.y, bounds.y + bounds.height - rect.height);
  return { ...rect, x: Math.min(Math.max(rect.x, bounds.x), maxX), y: Math.min(Math.max(rect.y, bounds.y), maxY) };
}

function targetKey(ctx: PluginContext, args: Record<string, unknown>): string | null {
  return str(args.key) || ctx.selectionKey;
}

export async function executeTool(name: string, rawArgs: string, ctx: PluginContext): Promise<ToolOutcome> {
  const args = parse(rawArgs);
  const bounds = ctx.layout.bounds;

  if (name === 'center_cell' || name === 'focus_cell' || name === 'move_cell') {
    const key = targetKey(ctx, args);
    if (!key) return { ok: false, summary: 'セルが選択されていません' };
    const rect = ctx.actions.getCellRect(key);
    if (!rect) return { ok: false, summary: `セル ${key} が見つかりません` };
    if (name === 'focus_cell') {
      ctx.actions.focusCell(key);
      return { ok: true, summary: `${key} へカメラを寄せました` };
    }
    const next =
      name === 'center_cell'
        ? { ...rect, x: Math.round(bounds.x + (bounds.width - rect.width) / 2), y: Math.round(bounds.y + (bounds.height - rect.height) / 2) }
        : { ...rect, x: rect.x + num(args.dx, 0), y: rect.y + num(args.dy, 0) };
    const clamped = clampInto(next, bounds);
    ctx.actions.moveCell(key, clamped);
    return { ok: true, summary: `${key} を (${Math.round(clamped.x)}, ${Math.round(clamped.y)}) へ移動` };
  }

  if (name === 'add_instances') {
    const inst = ctx.layout.instances.find((i) => i.key === ctx.selectionKey) ?? ctx.layout.instances[0];
    if (!inst) return { ok: false, summary: '表示中のセルがありません' };
    const count = Math.min(10, Math.max(1, Math.round(num(args.count, 2))));
    const added = ctx.actions.addExtraInstances({
      storyId: str(args.storyId) || inst.storyId,
      variantId: (str(args.variantId) || inst.variantId).split('#')[0],
      theme: args.theme === 'light' || args.theme === 'dark' ? args.theme : inst.theme,
      width: num(args.width, inst.width),
      locale: str(args.locale) || inst.locale,
      count,
    });
    if (added === 0) return { ok: false, summary: '対象の story / variant が見つかりません' };
    return { ok: true, summary: `${added} セルを追加（${str(args.theme) || inst.theme}）` };
  }

  if (name === 'generate_story') {
    const title = str(args.title, 'AI Story');
    const description = str(args.description, title);
    const file = str(args.file) || storyFileName(title);
    const code = str(args.code) || templateStoryCode(title, description, slugify(title));
    const res = await ctx.actions.writeStory({ file, code });
    if (!res.ok) return { ok: false, summary: `story の書き込みに失敗: ${res.error ?? 'unknown'}` };
    return { ok: true, summary: `story を生成: ${res.file ?? file}` };
  }

  if (name === 'add_mark') {
    const kind = args.kind === 'note' || args.kind === 'connect' ? args.kind : 'pin';
    const mark = await ctx.actions.addMark({ kind, text: str(args.text) || 'AI レビュー' });
    if (!mark) return { ok: false, summary: '注釈を置けませんでした（対象が見つかりません）' };
    return { ok: true, summary: `注釈を追加: ${mark.kind} ${mark.id.slice(0, 8)}` };
  }

  if (name === 'set_filter') {
    if (typeof args.query === 'string') ctx.actions.setQuery(args.query);
    if (Array.isArray(args.tags)) ctx.actions.setTags(args.tags.filter((t): t is string => typeof t === 'string'));
    return { ok: true, summary: `フィルタ: q=${str(args.query)} tags=${JSON.stringify(args.tags ?? [])}` };
  }

  if (name === 'describe_canvas') {
    return {
      ok: true,
      summary: `instances=${ctx.layout.instances.length} bounds=${Math.round(bounds.width)}x${Math.round(bounds.height)} selection=${ctx.selectionKey ?? 'なし'} q=${ctx.query} marks=${ctx.marks.length}`,
    };
  }

  return { ok: false, summary: `未知のツール: ${name}` };
}
