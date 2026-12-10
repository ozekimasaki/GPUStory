#!/usr/bin/env node
// `ego-browser nodejs` に verify スクリプトを食わせるランチャ。
// 検証スクリプトは run(ego) を export する ESM。ブラウザは ego lite の
// TaskSpace のみを使い、Chrome / puppeteer は起動しない。
//
// 使い方: node scripts/run-ego.mjs scripts/verify-csf.mjs [-- args...]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2];
if (!target) {
  console.error('usage: node scripts/run-ego.mjs <verify-script.mjs> [args...]');
  process.exit(2);
}
const targetPath = path.resolve(target);
if (!existsSync(targetPath)) {
  console.error(`見つかりません: ${targetPath}`);
  process.exit(2);
}
const args = process.argv.slice(3);
const opts = { node: process.execPath, repoRoot: path.resolve(here, '..') };

const wrapper = `
const ego = { taskSpace, listTaskSpaces, claimTaskSpace, takeOverTaskSpace };
try {
  const mod = await import(${JSON.stringify(pathToFileURL(targetPath).href)});
  if (typeof mod.run !== 'function') throw new Error('run(ego) を export してください: ${targetPath}');
  const result = await mod.run(ego, ${JSON.stringify(args)}, ${JSON.stringify(opts)});
  const ok = !result || result.ok !== false;
  console.log('EGO_RESULT ' + JSON.stringify({ ok }));
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error('EGO_ERROR ' + (error?.stack ?? error));
  console.log('EGO_RESULT ' + JSON.stringify({ ok: false }));
  process.exitCode = 1;
}
`;

const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'inherit'] });
let sawResult = null;
let stdout = '';
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  stdout += chunk;
});
child.stdin.end(wrapper);

child.on('error', (error) => {
  console.error(`ego-browser を起動できません: ${error.message}`);
  process.exit(127);
});

child.on('close', (code) => {
  const match = [...stdout.matchAll(/^EGO_RESULT (.+)$/gm)].pop();
  if (match) {
    try {
      sawResult = JSON.parse(match[1]);
    } catch {
      sawResult = null;
    }
  }
  if (sawResult) {
    process.exit(sawResult.ok ? 0 : 1);
  }
  process.exit(code ?? 1);
});
