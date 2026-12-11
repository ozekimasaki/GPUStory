// eval_node の子プロセス entry。親から stdin で 1 件の JSON を受け取り、
// vm でコードを実行して stdout に JSON 1 行だけ返す。プロセスは使い捨て。
// ここで渡すのは生 module ではなく capability API だけ。vm は境界ではないため、
// 親側の kill・Node permission model・API 上限と組み合わせる。
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import util from 'node:util';
import vm from 'node:vm';
import { EVAL_LIMITS, resolveReadPath, resolveWriteTarget } from './eval-policy.mjs';

const readStdin = async () => {
  process.stdin.setEncoding('utf8');
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return JSON.parse(data);
};

const input = await readStdin();
const root = path.resolve(String(input.root ?? process.cwd()));
const code = String(input.code ?? '');
const timeoutMs = Math.min(30000, Math.max(100, Number(input.timeoutMs) || 5000));
const allow = new Set(Array.isArray(input.allow) ? input.allow.filter((a) => typeof a === 'string') : []);
const writeEnabled = input.write === true;
const writeRoots = Array.isArray(input.writeRoots) ? input.writeRoots.filter((r) => typeof r === 'string') : [];
const fetchOrigins = new Set(
  (Array.isArray(input.fetchOrigins) ? input.fetchOrigins : [])
    .map((o) => {
      try {
        return new URL(String(o)).origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean),
);

const logs = [];
let logBytes = 0;
const pushLog = (level, args) => {
  if (logs.length >= EVAL_LIMITS.logLines || logBytes >= EVAL_LIMITS.logBytes) return;
  let text;
  try {
    text = args
      .map((a) => {
        if (typeof a === 'string') return a;
        try {
          return util.inspect(a, { depth: 2, breakLength: 100 });
        } catch {
          return String(a);
        }
      })
      .join(' ');
  } catch {
    text = '[uninspectable]';
  }
  const remain = EVAL_LIMITS.logBytes - logBytes;
  if (text.length > remain) text = text.slice(0, Math.max(0, remain - 15)) + '...[truncated]';
  logBytes += text.length;
  logs.push({ level, text });
};

const counts = { read: 0, write: 0, net: 0 };
const fail = (code, message) => Object.assign(new Error(message), { code });
const cap = (n, limit, label) => {
  if (n > limit) throw fail('E_TOO_LARGE', `${label} の上限（${limit} 回）を超えました`);
};

const readText = async (rel, maxBytes) => {
  counts.read += 1;
  cap(counts.read, EVAL_LIMITS.readCalls, 'fs 呼び出し');
  const { abs, rel: safeRel } = await resolveReadPath(root, rel);
  const st = await fs.stat(abs);
  if (!st.isFile()) throw fail('E_INVALID_ARGUMENT', `ファイルではありません: ${safeRel}`);
  const limit = Math.min(
    EVAL_LIMITS.readBytes,
    typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : EVAL_LIMITS.readBytes,
  );
  if (st.size > limit) throw fail('E_TOO_LARGE', `ファイルが大きすぎます: ${safeRel}（${st.size} > ${limit} bytes）`);
  const buf = await fs.readFile(abs);
  if (buf.length > limit) throw fail('E_TOO_LARGE', `ファイルが大きすぎます: ${safeRel}`);
  return buf.toString('utf8');
};

const readDir = async (rel = '.') => {
  counts.read += 1;
  cap(counts.read, EVAL_LIMITS.readCalls, 'fs 呼び出し');
  const { abs, rel: safeRel } = await resolveReadPath(root, rel);
  const entries = await fs.readdir(abs, { withFileTypes: true });
  return entries.slice(0, EVAL_LIMITS.dirEntries).map((e) => ({
    name: e.name,
    type: e.isDirectory() ? 'dir' : e.isFile() ? 'file' : e.isSymbolicLink() ? 'symlink' : 'other',
  }));
};

const stat = async (rel) => {
  counts.read += 1;
  cap(counts.read, EVAL_LIMITS.readCalls, 'fs 呼び出し');
  const { abs, rel: safeRel } = await resolveReadPath(root, rel);
  const st = await fs.stat(abs);
  return {
    path: safeRel,
    size: st.size,
    mtime: st.mtime.toISOString(),
    file: st.isFile(),
    directory: st.isDirectory(),
  };
};

const exists = async (rel) => {
  counts.read += 1;
  cap(counts.read, EVAL_LIMITS.readCalls, 'fs 呼び出し');
  try {
    await resolveReadPath(root, rel);
    return true;
  } catch {
    return false;
  }
};

const writeText = async (rel, content) => {
  if (!writeEnabled) throw fail('E_DISABLED', '書き込みは無効です（STORYCANVAS_ALLOW_WRITE=1 が必要）');
  counts.write += 1;
  cap(counts.write, EVAL_LIMITS.writeCalls, 'fs 書き込み');
  if (typeof content !== 'string') throw fail('E_INVALID_ARGUMENT', 'content は string で指定してください');
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > EVAL_LIMITS.writeBytes) throw fail('E_TOO_LARGE', `書き込みが大きすぎます（${bytes} bytes）`);
  const { abs, rel: safeRel } = await resolveWriteTarget(root, writeRoots, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content, 'utf8');
  return { path: safeRel, bytes };
};

const netFetch = async (url, opts = {}) => {
  counts.net += 1;
  cap(counts.net, EVAL_LIMITS.netCalls, 'net 呼び出し');
  const target = new URL(String(url));
  if (target.protocol !== 'http:' && target.protocol !== 'https:') throw fail('E_INVALID_ARGUMENT', 'http(s) 以外は許可されません');
  if (!fetchOrigins.has(target.origin)) throw fail('E_FORBIDDEN_ORIGIN', `origin が許可されていません: ${target.origin}`);
  const method = String(opts?.method ?? 'GET').toUpperCase();
  if (!['GET', 'POST', 'HEAD'].includes(method)) throw fail('E_INVALID_ARGUMENT', `method は GET / POST / HEAD のみです: ${method}`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EVAL_LIMITS.netTimeoutMs);
  try {
    let res;
    try {
      res = await fetch(target, { method, headers: opts?.headers, body: opts?.body, signal: controller.signal, redirect: 'manual' });
    } catch (e) {
      const cause = e && typeof e === 'object' ? e.cause : null;
      const detail = cause?.code || cause?.message || e?.message || String(e);
      throw fail('E_EXECUTION_FAILED', `fetch に失敗しました（${target.origin}）: ${detail}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > EVAL_LIMITS.netBytes) throw fail('E_TOO_LARGE', `応答が大きすぎます（${buf.length} bytes）`);
    return {
      status: res.status,
      ok: res.ok,
      headers: Object.fromEntries(res.headers.entries()),
      text: buf.toString('utf8'),
    };
  } finally {
    clearTimeout(timer);
  }
};

const sandbox = {};
const consoleShim = Object.freeze({
  log: (...a) => pushLog('log', a),
  info: (...a) => pushLog('info', a),
  warn: (...a) => pushLog('warn', a),
  error: (...a) => pushLog('error', a),
});
const bootstrap = [];

// capability はホスト関数をそのまま渡さない。vm コンテキスト内で作った関数から
// ホスト関数を呼び、戻り値も JSON 経由でコンテキスト側の値に戻す。これで
// `fn.constructor` からホストの Function へ抜ける古典的な vm 脱出を塞ぐ。
// vm 自体は境界ではないため、子プロセス / permission model / kill と併用する。
sandbox.__hostConsole = consoleShim;
bootstrap.push(`{
  const log = __hostConsole.log, info = __hostConsole.info, warn = __hostConsole.warn, error = __hostConsole.error;
  globalThis.console = Object.freeze({
    log: (...a) => log(...a),
    info: (...a) => info(...a),
    warn: (...a) => warn(...a),
    error: (...a) => error(...a),
  });
}
delete globalThis.__hostConsole;`);

if (allow.size > 0) {
  bootstrap.push(
    'globalThis.require = () => { throw new Error("require() は eval_node では廃止されました。allow の capability API（fs / net / os / process）を使ってください"); };',
  );
}
if (allow.has('fs')) {
  const fsCap = Object.freeze({
    readText,
    readDir,
    stat,
    exists,
    ...(writeEnabled ? { writeText } : {}),
  });
  sandbox.__hostFs = fsCap;
  bootstrap.push(`{
  const h = __hostFs;
  const clean = (v) => JSON.parse(JSON.stringify(v));
  const call = async (method, args) => {
    try {
      return await h[method](...args);
    } catch (e) {
      const err = new Error(String((e && e.message) || e));
      if (e && typeof e.code === 'string') err.code = e.code;
      throw err;
    }
  };
  const fs = {
    readText: (...a) => call('readText', a),
    readDir: async (...a) => clean(await call('readDir', a)),
    stat: async (...a) => clean(await call('stat', a)),
    exists: (...a) => call('exists', a),
  };
  if (h.writeText) fs.writeText = async (...a) => clean(await call('writeText', a));
  globalThis.fs = Object.freeze(fs);
}
delete globalThis.__hostFs;`);
}
if (allow.has('net')) {
  sandbox.__hostFetch = netFetch;
  bootstrap.push(`{
  const h = __hostFetch;
  const clean = (v) => JSON.parse(JSON.stringify(v));
  globalThis.fetch = async (...a) => {
    try {
      return clean(await h(...a));
    } catch (e) {
      const err = new Error(String((e && e.message) || e));
      if (e && typeof e.code === 'string') err.code = e.code;
      throw err;
    }
  };
}
delete globalThis.__hostFetch;`);
}
if (allow.has('os')) {
  const osCap = Object.freeze({
    cpus: () => os.cpus().map((c) => ({ model: c.model, speed: c.speed })),
    totalmem: () => os.totalmem(),
    freemem: () => os.freemem(),
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
  });
  sandbox.__hostOs = osCap;
  bootstrap.push(`{
  const h = __hostOs;
  const clean = (v) => JSON.parse(JSON.stringify(v));
  globalThis.os = Object.freeze({
    cpus: () => clean(h.cpus()),
    totalmem: () => h.totalmem(),
    freemem: () => h.freemem(),
    platform: h.platform,
    arch: h.arch,
    release: h.release,
  });
}
delete globalThis.__hostOs;`);
}
if (allow.has('process')) {
  const proc = Object.freeze({
    cwd: () => root,
    argv: ['node', 'eval_node'],
    env: {},
    platform: process.platform,
    version: process.version,
    arch: process.arch,
  });
  sandbox.__hostProc = proc;
  bootstrap.push(`{
  const h = __hostProc;
  globalThis.process = Object.freeze({
    cwd: () => h.cwd(),
    argv: Object.freeze([...h.argv]),
    env: Object.freeze({}),
    platform: h.platform,
    version: h.version,
    arch: h.arch,
  });
}
delete globalThis.__hostProc;`);
}

vm.createContext(sandbox, { name: 'storycanvas-eval', codeGeneration: { strings: false, wasm: false } });
vm.runInContext(bootstrap.join('\n'), sandbox, { filename: 'eval_node-bootstrap.js' });

const safe = (value) => {
  const seen = new WeakSet();
  let text;
  try {
    text = JSON.stringify(value, (_key, x) => {
      if (typeof x === 'function') return `[function ${x.name || 'anonymous'}]`;
      if (typeof x === 'bigint') return `${String(x)}n`;
      if (x instanceof Error) return { name: x.name, message: x.message, stack: x.stack };
      if (typeof x === 'object' && x !== null) {
        if (seen.has(x)) return '[circular]';
        seen.add(x);
      }
      return x;
    });
  } catch (e) {
    text = JSON.stringify(`serialize error: ${String(e)}`);
  }
  if (text === undefined) text = 'null';
  if (Buffer.byteLength(text, 'utf8') > EVAL_LIMITS.outputBytes) {
    return { value: text.slice(0, EVAL_LIMITS.outputBytes) + '...[truncated]', truncated: true };
  }
  return { value: text, truncated: false };
};

const reply = (result) => {
  process.stdout.write(JSON.stringify(result));
};

try {
  const wrapped = `(async () => {\n${code}\n})()`;
  const out = vm.runInContext(wrapped, sandbox, { filename: 'eval_node.js', timeout: timeoutMs });
  const value = await out;
  const encoded = safe(value);
  reply({ ok: true, value: encoded.value, truncated: encoded.truncated, logs });
} catch (e) {
  const message = String((e && e.stack) || e);
  const timedOut = e && (e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' || /Script execution timed out/.test(String(e && e.message)));
  const oom = /out of memory|heap limit|Allocation failed/i.test(message);
  const stable = typeof e?.code === 'string' && /^E_[A-Z_]+$/.test(e.code) ? e.code : null;
  reply({
    ok: false,
    error: timedOut ? `timeout ${timeoutMs}ms（vm の実行を停止しました）` : oom ? `メモリ上限を超えました: ${message}` : message,
    logs,
    code: timedOut ? 'E_TIMEOUT' : oom ? 'E_EXECUTION_FAILED' : (stable ?? 'E_EXECUTION_FAILED'),
  });
}