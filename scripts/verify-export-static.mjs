#!/usr/bin/env node
// 描画していない JSON story を static モードで 10 形式へ書き出せるか検証する。
// ブラウザは起動しない（ページ未接続でも export_to_files が server 側で完結する）。
// 生成物は finally で削除する。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startVite, verifyFetch } from './lib/verify-server.mjs';
import { createServerCaps, createToolEnv } from '../mcp/runtime.mjs';

const PORT = 5202;
const STORY_ID = 'gen-verify-static';
const STORY_REL = `src/stories/generated/${STORY_ID}.story.json`;
const TSX_ID = 'gen-verify-static-tsx';
const TSX_REL = `src/stories/generated/${TSX_ID}.story.tsx`;
const OUT_DIR = 'out/verify-static';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { dispatch } = await import('../src/core/index.ts');
const { ERROR_CODES } = await import('../src/core/errors.ts');

const spec = {
  schemaVersion: 1,
  id: STORY_ID,
  title: 'Static export card',
  tags: ['verify'],
  height: 180,
  widths: [360],
  state: { checked: false, result: 'idle' },
  markup: {
    tag: 'section',
    attrs: { 'aria-label': 'Static card' },
    children: [
      { tag: 'button', attrs: { type: 'button' }, text: 'Toggle', on: { click: [{ type: 'toggle', key: 'checked' }] } },
      { tag: 'p', when: 'checked', text: 'ON' },
      { tag: 'p', when: '!checked', text: 'OFF' },
      { tag: 'p', bind: 'result' },
      { tag: 'input', attrs: { type: 'text', placeholder: 'name' } },
    ],
  },
  variants: [{ id: 'default', label: 'Default' }],
};

async function cleanup() {
  await Promise.all([
    fs.rm(path.join(root, STORY_REL), { force: true }),
    fs.rm(path.join(root, TSX_REL), { force: true }),
    fs.rm(path.join(root, OUT_DIR), { recursive: true, force: true }),
  ]);
}

async function main() {
  await cleanup();
  let server;
  const checks = {};
  try {
    server = await startVite({
      root,
      port: PORT,
      env: { STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1', STORYCANVAS_ALLOW_CODE_GEN: '1' },
    });
    const created = await verifyFetch(`${server.base}/__storycanvas/agent/scaffold/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec, mode: 'json', overwrite: true, reload: false }),
    });
    const createdBody = await created.json();
    checks['create:ok'] = created.status === 200 && createdBody.storyId === STORY_ID;

    const caps = createServerCaps({ base: server.base, repoDir: root });
    const env = createToolEnv(caps);

    const exported = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, all: true, outDir: OUT_DIR, overwrite: true },
      env,
    );
    checks['static:ok'] = exported.ok === true;
    const payload = exported.ok ? JSON.parse(exported.text) : null;
    checks['auto:static'] = payload?.mode === 'static';
    checks['source:server'] = payload?.source === 'server';
    checks['formats:10'] = Array.isArray(payload?.files) && new Set(payload.files.map((f) => f.formatId)).size === 10;
    checks['files:nonempty'] =
      Array.isArray(payload?.files) && payload.files.length > 0 && payload.files.every((f) => f.bytes > 0);

    const html = await fs
      .readFile(path.join(root, OUT_DIR, STORY_ID, 'html', 'StaticExportCard.html'), 'utf8')
      .catch(() => '');
    checks['html:when-initial'] = html.includes('OFF') && !html.includes('>ON<');
    checks['html:bind-initial'] = html.includes('idle');
    checks['html:no-handlers'] = !/onclick=/i.test(html) && !/<button[^>]*\son[a-z]+=/i.test(html);
    checks['html:has-testid'] = html.includes(`data-testid="${STORY_ID}-default"`);

    const notes = Array.isArray(payload?.notes) ? payload.notes.join('\n') : '';
    checks['notes:static'] = Array.isArray(payload?.notes) && payload.notes.length > 0 && notes.length > 0;
    checks['notes:handlers'] = notes.includes('event handler');

    const react = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, formatId: 'react', mode: 'static', outDir: OUT_DIR, overwrite: true },
      env,
    );
    checks['explicit:static'] = react.ok === true && JSON.parse(react.text).mode === 'static';

    const missing = await dispatch(
      'export_to_files',
      { storyId: 'gen-does-not-exist', formatId: 'react', mode: 'static', outDir: OUT_DIR },
      env,
    );
    checks['missing:not-found'] = missing.ok === false && missing.code === ERROR_CODES.NOT_FOUND;

    // 素材はあるが一度も描画していない TSX は、JSON へ落とせないことを明示する。
    const tsxSpec = { ...spec, id: TSX_ID, title: 'Static TSX card' };
    const tsxCreated = await verifyFetch(`${server.base}/__storycanvas/agent/scaffold/story`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spec: tsxSpec, mode: 'tsx', overwrite: true, reload: false }),
    });
    checks['tsx:created'] = tsxCreated.status === 200;
    const unrendered = await dispatch(
      'export_to_files',
      { storyId: TSX_ID, formatId: 'react', mode: 'static', outDir: OUT_DIR, overwrite: true },
      env,
    );
    checks['tsx:unrendered-disabled'] = unrendered.ok === false && unrendered.code === ERROR_CODES.DISABLED;

    const live = await dispatch(
      'export_to_files',
      { storyId: STORY_ID, formatId: 'react', mode: 'live', outDir: OUT_DIR, overwrite: true },
      env,
    );
    checks['live:no-page-error'] = live.ok === false && live.code !== undefined;

    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
    console.log(`static export checks ${Object.keys(checks).map((k) => `${k}:${checks[k] ? 'ok' : 'fail'}`).join(' ')}`);
    if (payload?.notes) console.log(`notes ${JSON.stringify(payload.notes)}`);
    if (failed.length) {
      console.error(`FAILED ${failed.join(', ')}`);
      console.error(`export text: ${exported.ok ? exported.text.slice(0, 600) : `${exported.code} ${exported.text}`}`);
      process.exitCode = 1;
    }
    return { ok: failed.length === 0, checks };
  } finally {
    await server?.stop();
    await cleanup();
  }
}

main().then((result) => {
  console.log(`EGO_RESULT ${JSON.stringify(result)}`);
  if (!result.ok) process.exitCode = 1;
});
