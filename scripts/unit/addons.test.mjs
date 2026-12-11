import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addons } from '../../src/stories/addonStore.ts';
import {
  addonTabId,
  applyAddonPreset,
  defineAddon,
  getAddonSnapshot,
  isAddonTabId,
} from '../../src/stories/addons.ts';

test('defineAddon は panel/tool/decorator/parameters/annotations を登録する', () => {
  defineAddon({
    id: 'unit/a',
    title: 'Unit A',
    panel: { title: 'A panel', order: 5, render: () => null },
    tool: { render: () => null },
    decorators: [() => null],
    parameters: { unit: { a: 1 } },
    previewAnnotations: (annotations) => ({
      ...annotations,
      parameters: { ...(annotations.parameters ?? {}), unitFlip: true },
    }),
  });
  const snapshot = getAddonSnapshot();
  const panel = snapshot.panels.find((entry) => entry.id === 'unit/a/panel');
  assert.ok(panel);
  assert.equal(panel.title, 'A panel');
  assert.equal(panel.tabId, addonTabId('unit/a/panel'));
  assert.ok(isAddonTabId(panel.tabId));
  assert.ok(snapshot.tools.some((entry) => entry.id === 'unit/a/tool'));
  assert.equal(snapshot.decorators.length, 1);
  assert.deepEqual(snapshot.parameters.unit, { a: 1 });
  assert.equal(snapshot.annotationTransforms.length, 1);
  assert.equal(snapshot.annotationTransforms[0]({}).parameters.unitFlip, true);
  assert.ok(snapshot.registered.includes('unit/a'));
});

test('panel は order で並び、getElements は type で絞る', () => {
  defineAddon({ id: 'unit/b', panel: { title: 'B first', order: 1, render: () => null } });
  const snapshot = getAddonSnapshot();
  assert.equal(snapshot.panels[0].id, 'unit/b/panel');
  const panels = addons.getElements('panel');
  assert.ok(panels.some((entry) => entry.id === 'unit/b/panel'));
  assert.ok(panels.every((entry) => entry.type === 'panel'));
});

test('applyAddonPreset はオブジェクト addon を登録し、文字列は skipped に残す', () => {
  const result = applyAddonPreset({
    id: 'unit/preset',
    parameters: { unit: { preset: true } },
    decorators: [() => null],
    addons: [
      { id: 'unit/preset-addon', panel: { title: 'Preset panel', render: () => null } },
      '@storybook/addon-unknown',
    ],
  });
  assert.deepEqual(result.registered, ['unit/preset-addon', 'unit/preset']);
  assert.deepEqual(result.skipped, ['@storybook/addon-unknown']);
  const snapshot = getAddonSnapshot();
  assert.ok(snapshot.skipped.includes('@storybook/addon-unknown'));
  assert.ok(snapshot.panels.some((entry) => entry.id === 'unit/preset-addon/panel'));
  assert.deepEqual(snapshot.parameters.unit, { a: 1, preset: true });
});

test('channel は同じイベントを購読側と emit 側で往復する', () => {
  const channel = addons.getChannel();
  const seen = [];
  const off = channel.on('unit/ping', (value) => seen.push(value));
  channel.emit('unit/ping', 42);
  off();
  channel.emit('unit/ping', 43);
  assert.deepEqual(seen, [42]);
  assert.equal(channel.last('unit/ping')[0], 43);
});
