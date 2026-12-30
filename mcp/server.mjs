#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { assertNodeVersion } from './node-version.mjs';

assertNodeVersion();
const { dispatch, mcpToolSpecs } = await import('../runtime/core.mjs');
const { createServerCaps, createToolEnv, resolveBase } = await import('./runtime.mjs');

const caps = createServerCaps({ base: resolveBase(), repoDir: process.env.STORYCANVAS_REPO_DIR });
const env = createToolEnv(caps);

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const server = new Server({ name: 'storycanvas', version }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: mcpToolSpecs().map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters })),
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  try {
    const result = await dispatch(req.params.name, req.params.arguments ?? {}, env);
    const content = [];
    if (result.image) content.push({ type: 'image', data: result.image.pngBase64, mimeType: 'image/png' });
    content.push({ type: 'text', text: result.text });
    // text は従来どおり。失敗コードだけを _meta に載せ、文言に依存しないテストを可能にする。
    return { content, isError: !result.ok, ...(result.code ? { _meta: { 'storycanvas/code': result.code } } : {}) };
  } catch (e) {
    return {
      content: [{ type: 'text', text: String(e?.message ?? e) }],
      isError: true,
      _meta: { 'storycanvas/code': e?.code ?? 'E_INTERNAL' },
    };
  }
});

await server.connect(new StdioServerTransport());
