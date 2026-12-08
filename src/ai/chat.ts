import type { PluginContext } from '../plugins/types';
import { chat, type ChatMessage } from './client';
import { AI_TOOLS, executeTool } from './tools';

export interface AiLogEntry {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'error';
  text: string;
}

export const AI_SYSTEM_PROMPT = `あなたは StoryCanvas（無限キャンバスの UI カタログ）を操作するアシスタント。
ユーザーの依頼はツール呼び出しで実行する。座標やキーは推測せず、必要なら describe_canvas で確認する。
story を生成するときは code に完全な .story.tsx のソース（export const meta = defineStory({...}) を含む）を入れる。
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

export async function runAiTurn(ctx: PluginContext, prompt: string): Promise<AiLogEntry[]> {
  const out: AiLogEntry[] = [entry('user', prompt)];
  const messages: ChatMessage[] = [
    { role: 'system', content: `${AI_SYSTEM_PROMPT}\n\n${contextSummary(ctx)}` },
    { role: 'user', content: prompt },
  ];
  for (let round = 0; round < 2; round += 1) {
    const res = await chat(messages, AI_TOOLS);
    if (!res.ok || !res.message) {
      out.push(entry('error', res.error ?? 'AI の呼び出しに失敗しました'));
      return out;
    }
    const msg = res.message;
    if (msg.tool_calls?.length) {
      messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
      for (const tc of msg.tool_calls) {
        const outcome = await executeTool(tc.name, tc.arguments, ctx);
        out.push(entry('tool', `${tc.name}: ${outcome.summary}`));
        messages.push({ role: 'tool', tool_call_id: tc.id, content: outcome.summary });
      }
      continue;
    }
    out.push(entry('assistant', msg.content || '(応答なし)'));
    return out;
  }
  out.push(entry('assistant', 'ツール実行まで完了しました。'));
  return out;
}
