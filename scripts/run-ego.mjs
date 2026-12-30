#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { passed } from './lib/ego-result.mjs';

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
const env = Object.fromEntries(['STORYCANVAS_URL', 'STORYCANVAS_VERIFY_OUT'].filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
const wrapper = `
process.chdir(${JSON.stringify(opts.repoRoot)});
Object.assign(process.env, ${JSON.stringify(env)});
const ego = { createTaskSpace, useTaskSpace, listTaskSpaces };
try {
  const { requireResult } = await import(${JSON.stringify(pathToFileURL(path.join(here, 'lib/ego-result.mjs')).href)});
  const mod = await import(${JSON.stringify(pathToFileURL(targetPath).href)});
  if (typeof mod.run !== 'function') throw new Error('Verification must export run(ego)');
  const ok = requireResult(await mod.run(ego, ${JSON.stringify(args)}, ${JSON.stringify(opts)}));
  const { pendingFinishes } = await import(${JSON.stringify(pathToFileURL(path.join(here, 'lib/ego-driver.mjs')).href)});
  console.log('EGO_FINISH ' + JSON.stringify(pendingFinishes));
  console.log('EGO_RESULT ' + JSON.stringify({ ok }));
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error('EGO_ERROR ' + (error?.stack ?? error));
  console.log('EGO_RESULT ' + JSON.stringify({ ok: false }));
  process.exitCode = 1;
}
`;

const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] });
let stdout = '';
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  stdout += chunk;
});
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
  stdout += chunk;
});
child.stdin.end(wrapper);
child.on('error', (error) => {
  console.error(`ego-browser を起動できません: ${error.message}`);
  process.exitCode = 127;
});
child.on('close', async (code) => {
  if (!passed(stdout, code)) {
    console.error(`Verification runner rejected result (child exit ${code}): ${JSON.stringify(stdout.slice(-600))}`);
    process.exitCode = 1;
    return;
  }
  const marker = [...stdout.matchAll(/^EGO_FINISH (.+)$/gm)].pop();
  if (!marker) {
    process.exitCode = 1;
    return;
  }
  let finishing;
  try {
    finishing = JSON.parse(marker[1]);
  } catch {
    process.exitCode = 1;
    return;
  }
  if (!Array.isArray(finishing) || !finishing.every((entry) =>
    typeof entry?.name === 'string' && entry.name.trim().length > 0 &&
    Array.isArray(entry.keep) && entry.keep.every((label) => typeof label === 'string'),
  )) {
    console.error('Verification runner rejected malformed cleanup marker');
    process.exitCode = 1;
    return;
  }
  if (finishing.length === 0) return;
  const cleanup = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'inherit', 'inherit'] });
  cleanup.stdin.end(`for (const entry of ${JSON.stringify(finishing)}) {
    const task = await useTaskSpace(entry.name);
    await task.finish({ keep: entry.keep });
  }`);
  cleanup.on('error', () => { process.exitCode = 1; });
  cleanup.on('close', (cleanupCode) => { process.exitCode = cleanupCode === 0 ? 0 : 1; });
});
