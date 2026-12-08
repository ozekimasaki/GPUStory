import type { PluginContext } from '../plugins/types.ts';
import type { ToolResult, ToolSpec } from './tools.ts';

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ChatResult {
  ok: boolean;
  mock: boolean;
  message?: ChatMessage;
  error?: string;
}

export interface AiLogEntry {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'error';
  text: string;
}

export const AI_SYSTEM_PROMPT = `あなたは StoryCanvas（無限キャンバスの UI カタログ）を操作するアシスタント。
ユーザーの依頼はツール呼び出しで実行する。座標やキーは推測せず、必要なら describe_canvas で確認する。
story の生成やコードの編集はしない。できる操作はツールに定義されたものだけ。
回答は日本語で簡潔に。`;

export function contextSummary(ctx: PluginContext): string {
  const b = ctx.layout.bounds;
  return [
    `mode=${ctx.mode}`,
    `instances=${ctx.layout.instances.length}`,
    `bounds=${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}x${Math.round(b.height)}`,
    `selection=${ctx.selectionKey ?? 'なし'}`,
    `query=${ctx.query || 'なし'}`,
    `tags=${ctx.activeTags.join(',') || 'なし'}`,
    `marks=${ctx.marks.length}`,
  ].join(' / ');
}

let seq = 0;
const entry = (role: AiLogEntry['role'], text: string): AiLogEntry => {
  seq += 1;
  return { id: `e${seq}`, role, text };
};

export interface ChatTurn {
  prompt: string;
  system: string;
  tools: ToolSpec[];
  chat(messages: ChatMessage[], tools: ToolSpec[]): Promise<ChatResult>;
  execute(name: string, argsJson: string): Promise<ToolResult>;
  rounds?: number;
}

/** ブラウザの AI パネルと CLI の `ai chat` が共有する会話ループ。 */
export async function runChatTurn(turn: ChatTurn): Promise<AiLogEntry[]> {
  const out: AiLogEntry[] = [entry('user', turn.prompt)];
  const messages: ChatMessage[] = [
    { role: 'system', content: turn.system },
    { role: 'user', content: turn.prompt },
  ];
  for (let round = 0; round < (turn.rounds ?? 2); round += 1) {
    const res = await turn.chat(messages, turn.tools);
    if (!res.ok || !res.message) {
      out.push(entry('error', res.error ?? 'AI の呼び出しに失敗しました'));
      return out;
    }
    const msg = res.message;
    if (msg.tool_calls?.length) {
      messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
      for (const tc of msg.tool_calls) {
        const result = await turn.execute(tc.name, tc.arguments);
        const line = result.summary ?? result.text;
        out.push(entry('tool', `${tc.name}: ${line}`));
        messages.push({ role: 'tool', tool_call_id: tc.id, content: line });
      }
      continue;
    }
    out.push(entry('assistant', msg.content || '(応答なし)'));
    return out;
  }
  out.push(entry('assistant', 'ツール実行まで完了しました。'));
  return out;
}
