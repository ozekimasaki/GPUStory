import type { ChatMessage, ChatResult, ToolCall } from './chat.ts';

let seq = 0;

function call(name: string, args: Record<string, unknown>): ToolCall {
  seq += 1;
  return { id: `mock_${seq}`, name, arguments: JSON.stringify(args) };
}

function quoted(text: string): string | null {
  const m = /[「『"“]([^」』"”]{1,40})[」』"”]/.exec(text);
  return m ? m[1] : null;
}

const DIR: Record<string, [number, number]> = {
  右: [1, 0],
  left: [-1, 0],
  左: [-1, 0],
  下: [0, 1],
  down: [0, 1],
  上: [0, -1],
  up: [0, -1],
  right: [1, 0],
};
const DIR_RE = Object.keys(DIR).join('|');

/** 「右に 120」「120px 下へ」の両順から dx/dy を決める。数値が無ければ 0。 */
function parseMove(text: string): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  const add = (dir: string, n: string) => {
    const [vx, vy] = DIR[dir.toLowerCase()] ?? [0, 0];
    dx += vx * Number(n);
    dy += vy * Number(n);
  };
  for (const m of text.matchAll(new RegExp(`(${DIR_RE})\\s*(?:へ|に|だけ)?\\s*(\\d+)`, 'gi'))) add(m[1], m[2]);
  for (const m of text.matchAll(new RegExp(`(\\d+)\\s*(?:px)?\\s*(?:だけ)?\\s*(?:${DIR_RE})`, 'gi'))) add(m[2], m[1]);
  return { dx, dy };
}

function parseTags(text: string): string[] {
  const m = /タグ\s*([A-Za-z0-9_,\s、]+)/.exec(text);
  if (!m) return [];
  return m[1]
    .split(/[\s,、]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => /^[a-z0-9_-]{1,24}$/.test(t));
}

/** 実 API なしで検証できるための決定的な意図抽出。story 生成はしない（操作専用）。 */
export function planFor(text: string): ToolCall[] {
  const t = text.toLowerCase();
  const calls: ToolCall[] = [];
  if (/中央|center/.test(t)) calls.push(call('center_cell', {}));
  if (/フォーカス|拡大|寄せて|focus|zoom/.test(t)) calls.push(call('focus_cell', {}));
  if (/移動|動かし|動かす|ずらし|move|shift/.test(t)) calls.push(call('move_cell', parseMove(text)));
  if (/(増|追加|もっと|more|add)/.test(t)) {
    const theme = /ライト|light/.test(t) ? 'light' : 'dark';
    const count = /(\d+)/.exec(t);
    calls.push(call('add_instances', { theme, count: count ? Number(count[1]) : 2 }));
  }
  if (/ピン|注釈|マーク|pin|mark/.test(t)) {
    const kind = /ノート|note/.test(t) ? 'note' : 'pin';
    calls.push(call('add_mark', { kind, text: (quoted(text) ?? text).slice(0, 80) }));
  }
  if (/検索|フィルタ|filter|search/.test(t)) {
    const clear = /解除|クリア|リセット|clear|reset/.test(t);
    calls.push(call('set_filter', { query: clear ? '' : (quoted(text) ?? ''), tags: clear ? [] : parseTags(text) }));
  }
  if (/状態|概要|説明|何件|いくつ|describe|status/.test(t)) calls.push(call('describe_canvas', {}));
  return calls;
}

export function mockChat(messages: ChatMessage[]): ChatResult {
  if (messages.some((m) => m.role === 'tool')) {
    const results = messages.filter((m) => m.role === 'tool').map((m) => `- ${m.content}`);
    return {
      ok: true,
      mock: true,
      message: { role: 'assistant', content: `モック応答: 実行しました。\n${results.join('\n')}` },
    };
  }
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const calls = planFor(lastUser);
  if (calls.length) return { ok: true, mock: true, message: { role: 'assistant', content: '', tool_calls: calls } };
  return {
    ok: true,
    mock: true,
    message: {
      role: 'assistant',
      content:
        'モック応答: 使える操作は「セルを中央に」「セルにフォーカス」「右に 120 動かして」「ダークテーマで 3 増やして」「注釈を付けて」「〜を検索」「フィルタを解除して」「現在の状態は？」です。story の生成はしません。',
    },
  };
}
