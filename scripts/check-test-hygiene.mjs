#!/usr/bin/env node
// テスト側が実装の文言・タイミング・内部 id を推測していないかを検査する。
//
// 対象: scripts/verify-*.mjs と scripts/lib/*.mjs
// 規則:
//   ja-message-match  日本語の文字列／正規表現を、比較・includes・test に使っている
//                     （エラーメッセージや summary の文言一致は壊れやすい。code で判定する）
//   raw-sleep         sleep() / setTimeout() / setInterval() を直接呼んでいる
//                     （waitFor() で条件を待つ）
//   raw-element-id    find を経由せず 'e12' のような要素 id を直書きしている
//                     （freshFind / withTarget で都度取り直す）
//
// 例外:
//   - 設定ファイル scripts/test-hygiene.config.json の allow（file + rule + reason）
//   - 行末コメント `// hygiene-allow: raw-sleep`（複数はカンマ区切り）
//   - ファイル先頭付近の `// hygiene-allow-file: raw-sleep`
//
// 使い方: node scripts/check-test-hygiene.mjs [--json] [--quiet]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingExplicitResults } from './lib/explicit-result.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonOut = process.argv.includes('--json');
const quiet = process.argv.includes('--quiet');

const RULES = ['ja-message-match', 'raw-sleep', 'raw-element-id', 'explicit-result', 'machine-path'];
const JA = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/;

function loadAllow() {
  const file = path.join(root, 'scripts', 'test-hygiene.config.json');
  if (!existsSync(file)) return [];
  try {
    const body = JSON.parse(readFileSync(file, 'utf8'));
    return (body.allow ?? []).map((entry) => ({
      file: String(entry.file ?? '').replace(/\\/g, '/').replace(/^\.\//, ''),
      rule: typeof entry.rule === 'string' ? entry.rule : '*',
      reason: typeof entry.reason === 'string' ? entry.reason : '',
    }));
  } catch (error) {
    console.error(`test-hygiene: 設定を読めません: ${error?.message ?? error}`);
    process.exit(2);
  }
}

/** コメントを空白へ落とし、文字列を残す（比較の検出用）。改行と桁は保つ。 */
function stripComments(source) {
  return mask(source, { keepStrings: true });
}

/** コメントと文字列を空白へ落とす（コードのみの検出用）。 */
function stripCommentsAndStrings(source) {
  return mask(source, { keepStrings: false });
}

function mask(source, { keepStrings }) {
  let out = '';
  let state = 'code';
  let quote = '';
  let i = 0;
  const blank = (c) => (c === '\n' ? '\n' : ' ');
  while (i < source.length) {
    const c = source[i];
    const n = source[i + 1];
    if (state === 'line') {
      out += blank(c);
      if (c === '\n') state = 'code';
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        out += '  ';
        i += 2;
        state = 'code';
        continue;
      }
      out += blank(c);
      i += 1;
      continue;
    }
    if (state === 'string' || state === 'template') {
      if (c === '\\') {
        out += keepStrings ? c + (n ?? '') : blank(c) + blank(n ?? '');
        i += 2;
        continue;
      }
      if (c === quote) {
        out += keepStrings ? c : ' ';
        i += 1;
        state = 'code';
        continue;
      }
      out += keepStrings ? c : blank(c);
      i += 1;
      continue;
    }
    if (c === '/' && n === '/') {
      out += '  ';
      i += 2;
      state = 'line';
      continue;
    }
    if (c === '/' && n === '*') {
      out += '  ';
      i += 2;
      state = 'block';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      state = c === '`' ? 'template' : 'string';
      out += keepStrings ? c : ' ';
      i += 1;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** コメントから既知の規則名（と `*`）だけを拾う。後ろの説明文は無視する。 */
function parseList(value) {
  const rules = new Set();
  for (const token of value.split(/[,\s]+/)) {
    if (token === '*' || RULES.includes(token)) rules.add(token);
  }
  return rules;
}

function fileAllows(source) {
  const rules = new Set();
  for (const match of source.matchAll(/hygiene-allow-file:\s*([^*\n]+)/g)) {
    for (const rule of parseList(match[1])) rules.add(rule);
  }
  return rules;
}

function lineAllows(line) {
  const at = line.indexOf('hygiene-allow:');
  if (at < 0) return new Set();
  return parseList(line.slice(at + 'hygiene-allow:'.length));
}

function scanFile(rel, source, configAllow) {
  const findings = [];
  const commentsStripped = stripComments(source).split('\n');
  const codeOnly = stripCommentsAndStrings(source).split('\n');
  const original = source.split('\n');
  const fileRules = fileAllows(source);
  const allowFor = (rule) =>
    fileRules.has('*') || fileRules.has(rule) || configAllow.some((entry) => entry.file === rel && (entry.rule === '*' || entry.rule === rule));

  for (let index = 0; index < original.length; index += 1) {
    const line = original[index];
    const inline = lineAllows(line);
    const push = (rule, detail) => {
      if (inline.has(rule) || inline.has('*') || allowFor(rule)) return;
      findings.push({ file: rel, line: index + 1, rule, detail, code: line.trim().slice(0, 200) });
    };

    const code = codeOnly[index] ?? '';
    const timer = /\b(setTimeout|setInterval|sleep)\s*\(/.exec(code);
    if (timer) push('raw-sleep', `${timer[1]}() を直接呼んでいます（waitFor で条件を待つ）`);

    if (JA.test(code)) push('ja-message-match', '日本語を含む正規表現で文言を判定しています（error code で判定する）');

    const text = commentsStripped[index] ?? '';
    if (/\/(?:Users|home)\/[^\s/'"`]+\/|[a-z]:\\{1,2}Users\\{1,2}/i.test(text)) {
      push('machine-path', '機械固有のパスを使っています（BASE / OUT / import.meta.url から解決する）');
    }
    const cmp =
      /\.(includes|startsWith|endsWith|indexOf)\(\s*['"`][^'"`\n]*[\u3040-\u30ff\u3400-\u9fff][^'"`\n]*['"`]/.exec(text) ??
      /(?:===|!==|==|!=)\s*['"`][^'"`\n]*[\u3040-\u30ff\u3400-\u9fff][^'"`\n]*['"`]/.exec(text) ??
      /['"`][^'"`\n]*[\u3040-\u30ff\u3400-\u9fff][^'"`\n]*['"`]\s*(?:===|!==|==|!=)/.exec(text);
    if (cmp) push('ja-message-match', '日本語の文字列で一致を判定しています（error code で判定する）');

    const id = /(['"`])e\d{1,6}\1/.exec(text);
    if (id) push('raw-element-id', `要素 id ${id[0]} を直書きしています（freshFind / withTarget で取得する）`);
  }
  if (/^scripts\/verify-/.test(rel) && !allowFor('explicit-result')) {
    for (const line of missingExplicitResults(source, rel)) {
      findings.push({ file: rel, line, rule: 'explicit-result', detail: 'run は明示的な ok を持つ結果を返す必要があります', code: original[line - 1]?.trim() ?? '' });
    }
  }
  return findings;
}

const configAllow = loadAllow();
const files = [];
for (const name of readdirSync(path.join(root, 'scripts'))) {
  if (/^verify-.*\.mjs$/.test(name)) files.push(path.join('scripts', name));
}
const libDir = path.join(root, 'scripts', 'lib');
if (existsSync(libDir)) {
  for (const name of readdirSync(libDir)) {
    if (name.endsWith('.mjs')) files.push(path.join('scripts', 'lib', name));
  }
}

const findings = [];
for (const rel of files.sort()) {
  const absolute = path.join(root, rel);
  findings.push(...scanFile(rel, readFileSync(absolute, 'utf8'), configAllow));
}

if (jsonOut) {
  process.stdout.write(`${JSON.stringify({ files: files.length, findings }, null, 2)}\n`);
} else if (findings.length === 0) {
  if (!quiet) console.log(`test-hygiene: OK（${files.length} ファイル）`);
} else {
  for (const f of findings) {
    console.error(`${f.file}:${f.line}  [${f.rule}] ${f.detail}`);
    console.error(`    ${f.code}`);
  }
  console.error(`test-hygiene: ${findings.length} 件（${files.length} ファイル）。allowlist は scripts/test-hygiene.config.json または行末 hygiene-allow コメント。`);
}
process.exit(findings.length === 0 ? 0 : 1);
