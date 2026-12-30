import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const json = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));

test('source plugin versions match the package', () => {
  const { version } = json('package.json');
  for (const file of ['claude-plugin/.claude-plugin/plugin.json', 'storycanvas/.qoder-plugin/plugin.json']) {
    assert.equal(json(file).version, version, file);
  }
});

test('marketplace points to the source plugin and its icon is packaged', () => {
  const marketplace = json('.claude-plugin/marketplace.json');
  assert.equal(marketplace.plugins.length, 1);
  const entry = marketplace.plugins[0];
  assert.equal(entry.name, 'storycanvas');
  const manifest = json(`${entry.source}/.claude-plugin/plugin.json`);
  assert.equal(manifest.name, entry.name);
  const icon = readFileSync(new URL(`${entry.source}/${manifest.icon}`, root));
  assert.deepEqual([...icon.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(icon.readUInt32BE(16), 512);
  assert.equal(icon.readUInt32BE(20), 512);
});
