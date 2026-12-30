import test from 'node:test';
import assert from 'node:assert/strict';
import { missingExplicitResults } from '../lib/explicit-result.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('hygiene detects missing result without mistaking nested callbacks', () => {
  assert.equal(missingExplicitResults('export async function run() {}', 'verify.mjs').length, 1);
  assert.equal(missingExplicitResults('export async function run() { return {}; }', 'verify.mjs').length, 1);
  assert.equal(missingExplicitResults('export async function run() { if (true) return; return {ok:true}; }', 'verify.mjs').length, 1);
  assert.deepEqual(missingExplicitResults('export async function run() { [1].map(() => {return 2}); return {ok:true}; }', 'verify.mjs'), []);
  assert.deepEqual(missingExplicitResults('export async function run() { const result = {ok:false}; result.ok = true; return result; }', 'verify.mjs'), []);
});

test('hygiene rejects machine-specific paths but permits portable outputs and comments', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-hygiene-'));
  const scripts = path.join(root, 'scripts');
  try {
    await fs.mkdir(scripts);
    await fs.copyFile(new URL('../check-test-hygiene.mjs', import.meta.url), path.join(scripts, 'check-test-hygiene.mjs'));
    await fs.mkdir(path.join(scripts, 'lib'));
    await fs.symlink(fileURLToPath(new URL('../lib/explicit-result.mjs', import.meta.url)), path.join(scripts, 'lib', 'explicit-result.mjs'));
    for (const [source, expected] of [
      ['const out = "/Users/developer/project/output.png";', 1],
      ['const out = "/home/developer/project/output.png";', 1],
      ['const out = "C:\\\\Users\\\\developer\\\\output.png";', 1],
      ['// Prior output: /Users/developer/project/output.png\nconst out = `${OUT}output.png`;', 0],
    ]) {
      await fs.writeFile(path.join(scripts, 'verify-fixture.mjs'), `${source}\nexport async function run() { return { ok: true }; }\n`);
      const result = spawnSync(process.execPath, [path.join(scripts, 'check-test-hygiene.mjs'), '--json'], { encoding: 'utf8' });
      const report = JSON.parse(result.stdout);
      const findings = report.findings.filter((finding) => finding.file === 'scripts/verify-fixture.mjs');
      assert.equal(findings.filter((finding) => finding.rule === 'machine-path').length, expected, source);
      assert.equal(result.status, expected ? 1 : 0, result.stderr);
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
