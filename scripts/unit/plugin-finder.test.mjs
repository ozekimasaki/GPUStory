import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

for (const wrapper of ['claude-plugin/storycanvas-mcp.mjs', 'storycanvas/storycanvas-mcp.mjs']) {
  for (const mode of ['source', 'source-parent', 'installed', 'installed-explicit-root', 'packed']) {
    test(`${wrapper} locates ${mode} without changing the workspace root`, async () => {
      const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-finder-')));
      try {
        const project = path.join(dir, 'project');
        const cwd = path.join(project, 'nested');
        const packageDir = mode.startsWith('source') ? project : path.join(project, 'node_modules', '@ozekimasaki', 'storycanvas');
        const plugin = mode === 'packed' || mode === 'source-parent' ? path.join(packageDir, path.dirname(wrapper)) : path.join(dir, 'plugin');
        await fs.mkdir(plugin, { recursive: true });
        await fs.mkdir(cwd, { recursive: true });
        await fs.mkdir(path.join(packageDir, 'mcp'), { recursive: true });
        await fs.copyFile(new URL(`../../${wrapper}`, import.meta.url), path.join(plugin, 'start.mjs'));
        await fs.writeFile(path.join(packageDir, 'package.json'), JSON.stringify({ name: '@ozekimasaki/storycanvas', type: 'module', exports: { './package.json': './package.json' } }));
        await fs.writeFile(path.join(packageDir, 'mcp', 'server.mjs'), 'console.log(JSON.stringify({ workspace: process.env.STORYCANVAS_REPO_DIR, source: import.meta.url }));');
        const env = { ...process.env };
        delete env.STORYCANVAS_REPO_DIR;
        const explicitRoot = mode === 'source' || mode === 'installed-explicit-root';
        if (explicitRoot) env.STORYCANVAS_REPO_DIR = project;
        const result = spawnSync(process.execPath, [path.join(plugin, 'start.mjs')], { cwd, env, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
        const output = JSON.parse(result.stdout);
        assert.equal(output.workspace, explicitRoot || mode === 'source-parent' ? project : cwd);
        assert.equal(output.source, pathToFileURL(path.join(packageDir, 'mcp', 'server.mjs')).href);
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    });
  }
}
