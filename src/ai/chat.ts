import { AI_SYSTEM_PROMPT, aiToolSpecs, contextSummary, dispatch, runChatTurn } from '../core/index.ts';
import type { AiLogEntry } from '../core/index.ts';
import type { PluginContext } from '../plugins/types';
import { chat } from './client';

export async function runAiTurn(ctx: PluginContext, prompt: string): Promise<AiLogEntry[]> {
  return runChatTurn({
    prompt,
    system: `${AI_SYSTEM_PROMPT}\n\n${contextSummary(ctx)}`,
    tools: aiToolSpecs(),
    chat,
    execute: (name, argsJson) => dispatch(name, argsJson, { page: { ctx } }),
  });
}
