#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { assertNodeVersion } from '../mcp/node-version.mjs';

assertNodeVersion();
const { AI_SYSTEM_PROMPT, aiToolSpecs, dispatch, mcpToolSpecs, mockChat, runChatTurn } = await import('../runtime/core.mjs');
const { createServerCaps, createToolEnv, resolveBase, serverFetch } = await import('../mcp/runtime.mjs');

const USAGE = `storycanvas <command> [options]

  init [--root dir]                       既存設定を再利用、または設定ファイルを作成
  dev [--root dir] [--config f] [--port n]  開発サーバー（既定 127.0.0.1:5174）
  build [--root dir] [--config f] [--out dir] [--base path]
                                          静的 StoryCanvas をビルド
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
  pr_comment <pr> [--repo owner/repo] [--body text] [--post]
                                           既定は下書きのみ。--post で投稿
  capabilities                             サーバー／ページの能力とフラグ
  stories [storyId]                        ストーリー一覧（storyId で 1 件）
  select-story <storyId> [--variant v] [--theme light|dark] [--width n] [--locale ja]
  create-story <spec.json|json|@file> [--mode json|tsx] [--write] [--mount]
  add-variant <storyId> <variant.json|json|@file> [--write]
  create-component <spec.json|json|@file> [--write]
  delete-story <storyId> [--write]          生成 story を削除（既定 dry-run、gen- のみ）
  export-component <storyId> [--format react|... | --all] [--mode auto|live|static] [--out dir]
  write-file <path> <text|@file> [--base64] [--overwrite]
  eval <code|@file> [--node] [--timeout ms]  任意 JS（要 STORYCANVAS_ALLOW_EVAL_*）
  ai chat <prompt...>                      AI に操作を指示（未設定ならモック）

操作コマンド: --base <url>（既定 STORYCANVAS_URL → http://localhost:5174）
build の --base は静的配信のパス接頭辞。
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

/** `@file` なら読み、そうでなければ引数そのもの。 */
function readInline(value) {
  if (typeof value !== 'string') throw new Error('値が必要です');
  return value.startsWith('@') ? readFileSync(value.slice(1), 'utf8') : value;
}

function parseJsonArg(value) {
  try {
    return JSON.parse(readInline(value));
  } catch (e) {
    throw new Error(`JSON を解釈できません: ${String(e?.message ?? e)}`);
  }
}

async function aiChat(prompt) {
  const status = await serverFetch(base, `${base}/__storycanvas/ai/status`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const described = await dispatch('describe_canvas', {}, env);
  const system = `${AI_SYSTEM_PROMPT}\n\n${described.ok ? described.text : ''}`;
  const chat = status?.configured
    ? async (messages, tools) => {
        const r = await serverFetch(base, `${base}/__storycanvas/ai/chat`, {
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

function projectArg(name) {
  if (flags[name] === undefined) return undefined;
  if (typeof flags[name] !== 'string') throw new Error(`--${name} requires a value.`);
  return flags[name];
}

try {
  switch (command) {
    case 'init': {
      const { initProject } = await import('./project.mjs');
      process.stdout.write(`${JSON.stringify(await initProject({ cwd: projectArg('root') }), null, 2)}\n`);
      break;
    }
    case 'dev': {
      const { devProject } = await import('./project.mjs');
      const port = projectArg('port');
      const server = await devProject({ cwd: projectArg('root'), configFile: projectArg('config'), port: port === undefined ? 5174 : Number(port) });
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
        void server.close().then(() => process.exit(0));
      });
      break;
    }
    case 'build': {
      const { buildProject } = await import('./project.mjs');
      const result = await buildProject({ cwd: projectArg('root'), configFile: projectArg('config'), outDir: projectArg('out'), base: projectArg('base') });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      break;
    }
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
      else await call('pr_comment', { pr, repo: flags.repo, body: flags.body, dryRun: flags.post !== true });
      break;
    }
    case 'capabilities':
      await call('capabilities');
      break;
    case 'stories':
      await call('stories', rest[0] ? { storyId: rest[0] } : {});
      break;
    case 'select-story': {
      const [storyId] = rest;
      if (!storyId) usage();
      else
        await call('select_story', {
          storyId,
          variantId: flags.variant,
          theme: flags.theme,
          width: flags.width ? Number(flags.width) : undefined,
          locale: flags.locale,
        });
      break;
    }
    case 'create-story': {
      const [specArg] = rest;
      if (!specArg) usage();
      else
        await call('create_story', {
          spec: parseJsonArg(specArg),
          mode: flags.mode === 'tsx' ? 'tsx' : 'json',
          dryRun: flags.write !== true,
          mount: flags.mount === true,
          overwrite: flags.overwrite === true,
        });
      break;
    }
    case 'add-variant': {
      const [storyId, variantArg] = rest;
      if (!storyId || !variantArg) usage();
      else await call('add_story_variant', { storyId, variant: parseJsonArg(variantArg), dryRun: flags.write !== true });
      break;
    }
    case 'create-component': {
      const [specArg] = rest;
      if (!specArg) usage();
      else
        await call('create_component', {
          spec: parseJsonArg(specArg),
          dryRun: flags.write !== true,
          overwrite: flags.overwrite === true,
        });
      break;
    }
    case 'delete-story': {
      const [storyId] = rest;
      if (!storyId) usage();
      else
        await call('delete_story', {
          storyId,
          dryRun: flags.write !== true,
          ...(flags.reload === false ? { reload: false } : {}),
        });
      break;
    }
    case 'export-component': {
      const [storyId] = rest;
      if (!storyId) usage();
      else if (flags.out)
        await call('export_to_files', {
          storyId,
          ...(flags.all ? { all: true } : { formatId: flags.format ?? 'react' }),
          ...(flags.mode ? { mode: flags.mode } : {}),
          outDir: flags.out,
          overwrite: flags.overwrite === true,
        });
      else
        await call('export_component', {
          storyId,
          ...(flags.all ? { all: true } : { formatId: flags.format ?? 'react' }),
          ...(flags.mode ? { mode: flags.mode } : {}),
        });
      break;
    }
    case 'write-file': {
      const [path, content] = rest;
      if (!path || content === undefined) usage();
      else
        await call('write_file', {
          path,
          content: readInline(content),
          encoding: flags.base64 ? 'base64' : 'utf8',
          overwrite: flags.overwrite === true,
        });
      break;
    }
    case 'eval': {
      const [codeArg] = rest;
      if (!codeArg) usage();
      else
        await call(flags.node ? 'eval_node' : 'eval_page', {
          code: readInline(codeArg),
          timeoutMs: flags.timeout ? Number(flags.timeout) : undefined,
        });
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
