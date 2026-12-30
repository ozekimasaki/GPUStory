import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = fileURLToPath(new URL('../../', import.meta.url));

test('CLI executes compiled Node entries from inside node_modules', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-node-package-'));
  const installed = path.join(root, 'node_modules/storycanvas');
  try {
    await fs.mkdir(installed, { recursive: true });
    for (const file of ['package.json', 'cli', 'mcp', 'runtime', 'src/core', 'src/config', 'src/storybook/config.ts']) {
      await fs.cp(path.join(repo, file), path.join(installed, file), { recursive: true });
    }
    const cli = path.join(installed, 'cli/storycanvas.mjs');
    const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
    const tools = JSON.parse(run('tools'));
    const contract = JSON.parse(await fs.readFile(path.join(repo, 'contract/tools.json'), 'utf8'));
    assert.equal(tools.length, contract.toolCount);
    assert.deepEqual(tools.map(tool => tool.name), contract.tools.map(tool => tool.name));
    const initialized = JSON.parse(run('init'));
    assert.equal(initialized.created, true);
    assert.equal(initialized.root, await fs.realpath(root));
    assert.match(await fs.readFile(path.join(root, 'storycanvas.config.ts'), 'utf8'), /src\/\*\*\/\*\.stories\.tsx/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
