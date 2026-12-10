// オーサリング（JSON story / variant / component / file write / export_to_files）の検証。
// 書込フラグを on、codeGen を off にした独立 dev サーバーで実行し、生成物は finally で消す。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { openSpace, finish, gotoReady, sleep } from './lib/ego-driver.mjs';
import { startVite } from './lib/verify-server.mjs';

const PORT = 5198;
const STORY_ID = 'gen-verify-card';
const STORY_REL = `src/stories/generated/${STORY_ID}.story.json`;

const spec = {
  id: STORY_ID,
  title: 'Verify card',
  tags: ['verify'],
  height: 200,
  widths: [375],
  markup: {
    tag: 'article',
    attrs: { className: 'verify-card', 'aria-label': 'Verify card' },
    style: { padding: '16px', 'background-color': '#eef2ff' },
    children: [
      { tag: 'h1', text: 'Generated hero' },
      { tag: 'p', text: 'Created through storycanvas MCP.' },
      { tag: 'button', attrs: { type: 'button' }, text: 'Primary action' },
    ],
  },
  variants: [{ id: 'default', label: 'Default' }],
};

async function exists(file) {
  try {
    await fs.stat(file);
    return true;
  } catch {
    return false;
  }
}

async function cleanup(root) {
  await Promise.all([
    fs.rm(path.join(root, STORY_REL), { force: true }),
    fs.rm(path.join(root, `src/stories/generated/${STORY_ID}.story.tsx`), { force: true }),
    fs.rm(path.join(root, 'src/components/generated'), { recursive: true, force: true }),
    fs.rm(path.join(root, 'out/verify-export'), { recursive: true, force: true }),
    fs.rm(path.join(root, 'out/verify-write.txt'), { force: true }),
    fs.rm(path.join(root, '.storycanvas'), { recursive: true, force: true }),
  ]);
}

export async function run(ego, _args, opts = {}) {
  const root = opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const nodePath = opts.node ?? process.execPath;
  await cleanup(root);
  const server = await startVite({
    root,
    port: PORT,
    node: nodePath,
    env: { STORYCANVAS_ALLOW_WRITE: '1', STORYCANVAS_ALLOW_SCAFFOLD: '1', STORYCANVAS_ALLOW_CODE_GEN: '0' },
  });
  const { task, page } = await openSpace(ego);
  const client = new Client({ name: 'storycanvas-authoring', version: '0.0.1' });
  try {
    await gotoReady(page, `${server.url}?mode=gpu&lod=0`, { settle: 1000 });
    await client.connect(new StdioClientTransport({ command: nodePath, args: [`${root}/mcp/server.mjs`, '--base', server.base] }));
    const call = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      const text = r.content.find((c) => c.type === 'text')?.text ?? '';
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // テキストのまま
      }
      return { isError: r.isError === true, text, json };
    };

    const checks = {};
    const caps = await call('capabilities');
    checks.flags = caps.json?.server?.write === true && caps.json?.server?.scaffold === true && caps.json?.server?.codeGen === false;

    const dry = await call('create_story', { spec, dryRun: true });
    checks.dryRun = !dry.isError && dry.json?.storyId === STORY_ID && !(await exists(path.join(root, STORY_REL)));

    const made = await call('create_story', { spec, dryRun: false, waitMs: 6000, reload: true });
    checks.created = !made.isError && made.json?.registered === true && (await exists(path.join(root, STORY_REL)));
    if (!checks.created) console.log('create_story', dry.text, made.text);

    const listed = await call('stories', { storyId: STORY_ID });
    checks.listed = !listed.isError && listed.json?.stories?.[0]?.variants?.some((v) => v.id === 'default');

    const alt = {
      id: 'alt',
      label: 'Alt',
      markup: { tag: 'p', text: 'Alternative variant' },
    };
    const variant = await call('add_story_variant', { storyId: STORY_ID, variant: alt, dryRun: false });
    const onDisk = JSON.parse(await fs.readFile(path.join(root, STORY_REL), 'utf8'));
    checks.variant = !variant.isError && onDisk.variants.length === 2 && onDisk.variants[1].id === 'alt';

    // HMR 後の registry に alt が載るまで待つ（stories ツールで観測）。
    const altVisible = await (async () => {
      const until = Date.now() + 8000;
      for (;;) {
        const r = await call('stories', { storyId: STORY_ID });
        if (r.json?.stories?.[0]?.variants?.some((v) => v.id === 'alt')) return true;
        if (Date.now() > until) return false;
        await sleep(300);
      }
    })();
    checks.variantHot = altVisible;

    const added = await call('add_instances', { storyId: STORY_ID, variantId: 'default', count: 1 });
    checks.mounted = !added.isError && /1 セル/.test(added.text);
    await sleep(1200);
    const selected = await call('select_story', { storyId: STORY_ID });
    checks.selected = !selected.isError && selected.json?.selected >= 1;
    await sleep(1500);

    const noCode = await call('create_component', {
      spec: { name: 'VerifyBadge', markup: { tag: 'span', text: 'badge' } },
      dryRun: false,
    });
    checks.codeGenOff = noCode.isError && /ALLOW_CODE_GEN/.test(noCode.text);

    const tsx = await call('create_story', { spec, mode: 'tsx', dryRun: false });
    checks.tsxOff = tsx.isError && /ALLOW_CODE_GEN/.test(tsx.text);

    const invalid = await call('create_story', { spec: { ...spec, id: 'not-gen' } });
    checks.invalidSpec = invalid.isError && /gen-/.test(invalid.text);

    const exp = await call('export_to_files', { storyId: STORY_ID, formatId: 'react', outDir: 'out/verify-export', overwrite: true });
    const expFiles = exp.json?.files ?? [];
    checks.exported = !exp.isError && expFiles.length >= 1 && (await exists(path.join(root, expFiles[0]?.path ?? 'missing')));
    if (!checks.exported) console.log('export_to_files', exp.text);

    const wrote = await call('write_file', { path: 'out/verify-write.txt', content: 'hello' });
    const body = await fs.readFile(path.join(root, 'out/verify-write.txt'), 'utf8').catch(() => '');
    checks.wrote = !wrote.isError && body === 'hello';
    const again = await call('write_file', { path: 'out/verify-write.txt', content: 'hello2' });
    checks.overwriteGuard = again.isError && /overwrite/.test(again.text);

    const edited = await call('edit_generated_file', {
      path: STORY_REL,
      content: JSON.stringify({ ...onDisk, title: 'Dry run title' }),
      dryRun: true,
    });
    const unchanged = JSON.parse(await fs.readFile(path.join(root, STORY_REL), 'utf8'));
    checks.editDryRun = !edited.isError && edited.json?.dryRun === true && unchanged.title === spec.title;

    await page.evaluate(() => localStorage.removeItem('storycanvas.ai.instances.v1'));
    await fs.mkdir('/Users/hypersthene/lab/GPUStory-verify', { recursive: true });
    await page.screenshot({ path: '/Users/hypersthene/lab/GPUStory-verify/authoring.png' });
    console.log('AUTHORING', JSON.stringify(checks, null, 2));
    return { ok: Object.values(checks).every(Boolean) };
  } finally {
    try {
      await client.close();
    } catch {
      // 接続前失敗
    }
    await cleanup(root);
    await finish(task);
    await server.stop();
  }
}
