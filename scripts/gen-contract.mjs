#!/usr/bin/env node
// MCP の公開契約（ツール一覧 + エラーコード）を contract/tools.json へ書き出す。
// テストはこのファイルを参照し、ツール数や schema をハードコードしない。
//
//   node scripts/gen-contract.mjs          生成して上書き
//   node scripts/gen-contract.mjs --check  差分があれば exit 1（CI 用）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_PROTOCOL } from '../src/core/protocol.ts';
import { mcpToolSpecs } from '../src/core/tools.ts';
import { ERROR_CODES } from '../src/core/errors.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'contract', 'tools.json');
const check = process.argv.includes('--check');

function buildContract() {
  const tools = mcpToolSpecs();
  return {
    protocol: AGENT_PROTOCOL,
    errorCodes: { ...ERROR_CODES },
    toolCount: tools.length,
    tools,
  };
}

function summarize(a, b) {
  const lines = [];
  if (a?.protocol !== b?.protocol) lines.push(`protocol: ${a?.protocol} -> ${b?.protocol}`);
  if (a?.toolCount !== b?.toolCount) lines.push(`toolCount: ${a?.toolCount} -> ${b?.toolCount}`);
  const namesA = new Set((a?.tools ?? []).map((t) => t.name));
  const namesB = new Set((b.tools ?? []).map((t) => t.name));
  const added = [...namesB].filter((n) => !namesA.has(n));
  const removed = [...namesA].filter((n) => !namesB.has(n));
  if (added.length) lines.push(`追加: ${added.join(', ')}`);
  if (removed.length) lines.push(`削除: ${removed.join(', ')}`);
  if (!added.length && !removed.length && a?.toolCount === b.toolCount) {
    const changed = (b.tools ?? [])
      .filter((tool, i) => JSON.stringify(tool) !== JSON.stringify(a?.tools?.[i]))
      .map((tool) => tool.name);
    if (changed.length) lines.push(`schema/説明が変化: ${changed.join(', ')}`);
  }
  const codesA = a?.errorCodes ?? {};
  const codesB = b.errorCodes ?? {};
  const codeKeys = new Set([...Object.keys(codesA), ...Object.keys(codesB)]);
  const codeDiff = [...codeKeys].filter((k) => codesA[k] !== codesB[k]);
  if (codeDiff.length) lines.push(`errorCodes が変化: ${codeDiff.join(', ')}`);
  return lines;
}

const next = buildContract();
const text = `${JSON.stringify(next, null, 2)}\n`;

if (!check) {
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, text);
  console.log(`contract: ${path.relative(root, outFile)} を更新（${next.toolCount} tools）`);
  process.exit(0);
}

let current;
try {
  current = JSON.parse(readFileSync(outFile, 'utf8'));
} catch (error) {
  console.error(`contract: ${path.relative(root, outFile)} を読めません（node scripts/gen-contract.mjs で生成）: ${error?.message ?? error}`);
  process.exit(1);
}

if (JSON.stringify(current) === JSON.stringify(next)) {
  console.log(`contract: OK（${next.toolCount} tools / protocol ${next.protocol}）`);
  process.exit(0);
}

console.error('contract: 差分があります。node scripts/gen-contract.mjs で更新し、内容を確認して commit してください。');
for (const line of summarize(current, next)) console.error(`  - ${line}`);
process.exit(1);
