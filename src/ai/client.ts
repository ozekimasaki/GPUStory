import type { StoryWriteResult } from '../plugins/types';
import { mockChat } from './mock';

const API = '/__storycanvas/ai';

export interface AiStatus {
  configured: boolean;
  model: string | null;
  baseUrl: string | null;
  mock: boolean;
}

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

export async function fetchAiStatus(): Promise<AiStatus> {
  try {
    const r = await fetch(`${API}/status`);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as AiStatus;
  } catch {
    return { configured: false, model: null, baseUrl: null, mock: true };
  }
}

/** 未設定ならモック応答に落とす。実 API を叩くのは dev サーバーが設定を持つときだけ。 */
export async function chat(messages: ChatMessage[], tools: unknown[]): Promise<ChatResult> {
  const status = await fetchAiStatus();
  if (!status.configured) return mockChat(messages);
  try {
    const r = await fetch(`${API}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages, tools }),
    });
    const body = (await r.json()) as { message?: ChatMessage; error?: string };
    if (!r.ok || !body.message) return { ok: false, mock: false, error: body.error ?? `chat ${r.status}` };
    return { ok: true, mock: false, message: body.message };
  } catch (e) {
    return { ok: false, mock: false, error: String(e) };
  }
}

export async function writeStory(input: { file?: string; code: string }): Promise<StoryWriteResult> {
  try {
    const r = await fetch(`${API}/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await r.json()) as { ok?: boolean; file?: string; error?: string };
    if (!r.ok || !body.ok) return { ok: false, error: body.error ?? `write ${r.status}` };
    return { ok: true, file: body.file };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function readStory(file: string): Promise<{ ok: boolean; code?: string; error?: string }> {
  try {
    const r = await fetch(`${API}/story?file=${encodeURIComponent(file)}`);
    const body = (await r.json()) as { code?: string; error?: string };
    if (!r.ok || typeof body.code !== 'string') return { ok: false, error: body.error ?? `read ${r.status}` };
    return { ok: true, code: body.code };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
