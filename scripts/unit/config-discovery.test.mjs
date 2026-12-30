import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { discoverConfig } from '../../src/config/discover.ts';
import { normalizeMainConfig } from '../../src/storybook/config.ts';

const fixture = async (fn) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'storycanvas-config-'));
  try {
    await fn(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
};

const writeConfig = async (root, relative) => {
  const file = path.join(root, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, 'export default { stories: [] };\n');
  return file;
};

test('config discovery finds the nearest Storybook project from a nested cwd', () => fixture(async (root) => {
  await writeConfig(root, '.storybook/main.ts');
  const project = path.join(root, 'packages', 'ui');
  const configFile = await writeConfig(project, '.storybook/main.ts');
  const cwd = path.join(project, 'src', 'components');
  await fs.mkdir(cwd, { recursive: true });
  assert.deepEqual(await discoverConfig({ cwd }), { root: project, configDir: path.dirname(configFile), configFile });
}));

test('standalone config takes precedence at the same project root', () => fixture(async (root) => {
  await writeConfig(root, '.storybook/main.ts');
  const configFile = await writeConfig(root, 'storycanvas.config.ts');
  assert.deepEqual(await discoverConfig({ cwd: root }), { root, configDir: root, configFile });
}));

test('an explicit config resolves against cwd and never falls back when missing', () => fixture(async (root) => {
  await writeConfig(root, '.storybook/main.ts');
  const configFile = await writeConfig(root, 'custom/main.ts');
  assert.deepEqual(await discoverConfig({ cwd: root, configFile: 'custom/main.ts' }), {
    root, configDir: path.dirname(configFile), configFile,
  });
  await assert.rejects(discoverConfig({ cwd: root, configFile: 'missing.ts' }), { code: 'ENOENT' });
}));

test('an explicit config outside the project root is rejected', () => fixture(async (root) => {
  const project = path.join(root, 'project');
  await fs.mkdir(project);
  const outside = await writeConfig(root, 'elsewhere/main.ts');
  await assert.rejects(discoverConfig({ cwd: project, configFile: '../elsewhere/main.ts' }), /inside the project root/);
  await assert.rejects(discoverConfig({ cwd: project, configFile: outside }), /inside the project root/);
}));

test('no config returns null and a directory named like a config is ignored', () => fixture(async (root) => {
  await fs.mkdir(path.join(root, 'storycanvas.config.ts'));
  assert.equal(await discoverConfig({ cwd: root }), null);
}));

test('normalization preserves an explicitly empty story list', () => {
  const root = path.resolve(os.tmpdir(), 'storycanvas-empty-config');
  const options = { root, configDir: path.join(root, '.storybook') };
  const empty = normalizeMainConfig({ stories: [] }, options);
  assert.deepEqual(empty.stories, []);
  assert.deepEqual(empty.storyGlobsNative, []);
  assert.deepEqual(empty.storyGlobsCsf, []);
  assert.ok(normalizeMainConfig(undefined, options).stories.length > 0);
});
