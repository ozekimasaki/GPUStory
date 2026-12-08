import type { ChatMessage, ChatResult, ToolCall } from './client';

let seq = 0;

function call(name: string, args: Record<string, unknown>): ToolCall {
  seq += 1;
  return { id: `mock_${seq}`, name, arguments: JSON.stringify(args) };
}

function quoted(text: string): string | null {
  const m = /[「『"“]([^」』"”]{1,40})[」』"”]/.exec(text);
  return m ? m[1] : null;
}

/** 実 API なしで検証できるための決定的な意図抽出。 */
export function planFor(text: string): ToolCall[] {
  const t = text.toLowerCase();
  const calls: ToolCall[] = [];
  if (/中央|center/.test(t)) calls.push(call('center_cell', {}));
  if (/フォーカス|拡大|focus/.test(t)) calls.push(call('focus_cell', {}));
  if (/(増|追加|もっと|more|add)/.test(t)) {
    const theme = /ライト|light/.test(t) ? 'light' : 'dark';
    calls.push(call('add_instances', { theme, count: 2 }));
  }
  if (/(生成|つくって|作って|generate|create)/.test(t) && /(story|ストーリー)/.test(t)) {
    const title = quoted(text) ?? 'AI Story';
    calls.push(call('generate_story', { title, description: text }));
  }
  if (/ピン|注釈|マーク|pin|mark/.test(t)) {
    calls.push(call('add_mark', { kind: 'pin', text: (quoted(text) ?? text).slice(0, 80) }));
  }
  if (/検索|フィルタ|filter|search/.test(t)) {
    calls.push(call('set_filter', { query: quoted(text) ?? '' }));
  }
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
        'モック応答: 使える操作は「セルを中央に」「セルにフォーカス」「ダークテーマで増やして」「story を生成して」「注釈を付けて」「〜を検索」です。',
    },
  };
}
