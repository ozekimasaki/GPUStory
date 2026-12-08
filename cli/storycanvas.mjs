#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { assertNodeVersion } from '../mcp/node-version.mjs';

assertNodeVersion();
const { AI_SYSTEM_PROMPT, aiToolSpecs, dispatch, mcpToolSpecs, mockChat, runChatTurn } = await import('../src/core/index.ts');
const { createServerCaps, createToolEnv, resolveBase } = await import('../mcp/runtime.mjs');

const USAGE = `storycanvas <command> [options]

  tools                                    公開ツール一覧（JSON）
  call <tool> [json]                       任意のツールを直接呼ぶ
  view [--rect x,y,w,h]                    要素ツリー（world 座標で絞り込み可）
  find <query> [--limit n]                 name/text の部分一致検索
  capture <target> [--scale n] [--out f]   PNG 撮影（target は要素 id か view）
  describe                                 表示状態の要約
  mark [--kind pin|note|connect] [--target id] [--to id] [--text s]
  marks                                    注釈一覧
  unmark <id>
  resolve <id> [--open]                    解決済みにする（--open で再オープン）
  export                                   未解決の注釈を markdown にまとめる
  pr_comment <pr> [--repo owner/repo] [--body text] [--dry-run]
  ai chat <prompt...>                      AI に操作を指示（未設定ならモック）

共通: --base <url>（既定 STORYCANVAS_URL → http://localhost:5174）
`;

const positional = [];
const flags = {};
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq > 0) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      flags[arg.slice(2)] = true;
      continue;
    }
    flags[arg.slice(2)] = next;
    i += 1;
  }
}
const [command, ...rest] = positional;

const usage = () => {
  process.stderr.write(USAGE);
  process.exitCode = 1;
};

const base = resolveBase().replace(/\/$/, '');
const caps = createServerCaps({ base, repoDir: process.env.STORYCANVAS_REPO_DIR });
const env = createToolEnv(caps);

function emit(result) {
  if (result.image && typeof flags.out === 'string') writeFileSync(flags.out, Buffer.from(result.image.pngBase64, 'base64'));
  if (!result.ok) {
    process.stderr.write(`${result.text}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${result.text}\n`);
}

const call = async (name, args = {}) => emit(await dispatch(name, args, env));

function parseRect(value) {
  const [x, y, width, height] = String(value).split(',').map(Number);
  if (![x, y, width, height].every(Number.isFinite)) throw new Error('--rect は x,y,width,height の数値で指定してください');
  return { x, y, width, height };
}

async function aiChat(prompt) {
  const status = await fetch(`${base}/__storycanvas/ai/status`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const described = await dispatch('describe_canvas', {}, env);
  const system = `${AI_SYSTEM_PROMPT}\n\n${described.ok ? described.text : ''}`;
  const chat = status?.configured
    ? async (messages, tools) => {
        const r = await fetch(`${base}/__storycanvas/ai/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ messages, tools }),
        });
        const body = await r.json();
        if (!r.ok || !body.message) return { ok: false, mock: false, error: body.error ?? `chat ${r.status}` };
        return { ok: true, mock: false, message: body.message };
      }
    : (messages) => mockChat(messages);
  const entries = await runChatTurn({
    prompt,
    system,
    tools: aiToolSpecs(),
    chat,
    execute: (name, argsJson) => dispatch(name, argsJson, env),
  });
  for (const e of entries) process.stdout.write(`${e.role}: ${e.text}\n`);
  if (entries.some((e) => e.role === 'error')) process.exitCode = 1;
}

try {
  switch (command) {
    case 'tools':
      process.stdout.write(`${JSON.stringify(mcpToolSpecs(), null, 2)}\n`);
      break;
    case 'call': {
      const [name, jsonArgs] = rest;
      if (!name) usage();
      else await call(name, jsonArgs ? JSON.parse(jsonArgs) : {});
      break;
    }
    case 'view':
      await call('view', flags.rect ? { rect: parseRect(flags.rect) } : {});
      break;
    case 'find': {
      const [query] = rest;
      if (!query) usage();
      else await call('find', { query, limit: flags.limit ? Number(flags.limit) : undefined });
      break;
    }
    case 'capture': {
      const [target] = rest;
      if (!target) usage();
      else await call('capture', { target, scale: flags.scale ? Number(flags.scale) : undefined });
      break;
    }
    case 'describe':
      await call('describe_canvas');
      break;
    case 'mark':
      await call('add_mark', {
        kind: typeof flags.kind === 'string' ? flags.kind : 'pin',
        target: flags.target,
        to: flags.to,
        text: flags.text,
      });
      break;
    case 'marks':
      await call('marks');
      break;
    case 'unmark': {
      const [id] = rest;
      if (!id) usage();
      else await call('unmark', { id });
      break;
    }
    case 'resolve': {
      const [id] = rest;
      if (!id) usage();
      else await call('resolve', { id, resolved: flags.open !== true });
      break;
    }
    case 'export':
      await call('export');
      break;
    case 'pr_comment': {
      const [pr] = rest;
      if (!pr) usage();
      else await call('pr_comment', { pr, repo: flags.repo, body: flags.body, dryRun: flags['dry-run'] === true });
      break;
    }
    case 'ai': {
      const [sub, ...words] = rest;
      if (sub !== 'chat' || words.length === 0) usage();
      else await aiChat(words.join(' '));
      break;
    }
    default:
      usage();
  }
} catch (e) {
  process.stderr.write(`${String(e?.message ?? e)}\n`);
  process.exitCode = 1;
}
