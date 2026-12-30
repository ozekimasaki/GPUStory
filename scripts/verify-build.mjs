// Phase 9: static build / index.json / base path / SPA fallback / deep link（ego lite）。
// 1) `storybook build` 相当の CLI を実行、2) 成果物を静的配信し、3) ブラウザで deep link を検証。
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = `${OUT}phase9/`;
const OUT_DIR = path.join(ROOT, 'storybook-static');
const BASE_PATH = '/sb/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

function startStaticServer() {
  const server = http.createServer((req, res) => {
    void (async () => {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
      if (pathname === '/sb') {
        res.writeHead(301, { location: '/sb/' });
        res.end();
        return;
      }
      if (!pathname.startsWith(BASE_PATH)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const rel = pathname.slice(BASE_PATH.length);
      const file = path.join(OUT_DIR, rel || 'index.html');
      if (!file.startsWith(OUT_DIR)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      try {
        const stat = await fs.stat(file);
        if (stat.isFile()) {
          res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
          res.end(await fs.readFile(file));
          return;
        }
      } catch {
        // fall through to SPA fallback
      }
      if (!path.extname(rel)) {
        res.writeHead(200, { 'content-type': MIME['.html'] });
        res.end(await fs.readFile(path.join(OUT_DIR, 'index.html')));
        return;
      }
      res.writeHead(404);
      res.end('not found');
    })();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function postJson(server, pathname) {
  const { port } = server.address();
  return fetch(`http://127.0.0.1:${port}${pathname}`).then(async (response) => ({
    status: response.status,
    text: await response.text(),
  }));
}

export async function run(ego, _args, opts = {}) {
  const nodePath = opts.node ?? process.execPath;
  await fs.mkdir(DIR, { recursive: true });
  // CLI は通常の node で起動する。ego の Node ヘルパーはスクリプト引数を取らず stdin 実行専用のため。
  const build = await execFileAsync(nodePath, ['cli/build-storybook.mjs', '--base', BASE_PATH], {
    cwd: ROOT,
    timeout: 10 * 60 * 1000,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, CI: '1' },
  });
  const lines = build.stdout.trim().split('\n');
  const start = lines.findIndex((line) => line.trim() === '{');
  if (start < 0) throw new Error(`build storybook did not print a summary:\n${build.stdout}\n${build.stderr}`);
  const summary = JSON.parse(lines.slice(start).join('\n'));
  await fs.writeFile(`${DIR}build-stdout.txt`, `${build.stdout}\n${build.stderr}`);

  const failures = [];
  const need = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  const indexRaw = await fs.readFile(path.join(OUT_DIR, 'index.json'), 'utf8');
  const index = JSON.parse(indexRaw);
  const entries = Object.values(index.entries ?? {});
  const storyEntries = entries.filter((entry) => entry.type === 'story');
  const docsEntries = entries.filter((entry) => entry.type === 'docs');
  need(index.v === 5, `index v: ${index.v}`);
  // 固定件数ではなく、同じ main config から dev が配る index と一致することを見る
  // （story を足しても壊れず、build と dev の乖離だけを検出する）。
  const devIndex = await fetch(`${BASE}index.json`, { cache: 'no-store' }).then((response) => response.json());
  const builtIds = Object.keys(index.entries ?? {}).sort();
  const devIds = Object.keys(devIndex.entries ?? {}).sort();
  need(builtIds.length > 0, 'built index is empty');
  need(
    JSON.stringify(builtIds) === JSON.stringify(devIds),
    `built index differs from dev: built=${builtIds.length} dev=${devIds.length}`,
  );
  need(entries.some((entry) => entry.id === 'csf-status-badge--docs'), 'autodocs entry missing from index.json');
  need(entries.some((entry) => entry.id === 'csf-status-badge--default'), 'story entry missing from index.json');
  need(summary.stories === storyEntries.length, 'CLI summary stories mismatch');

  const html = await fs.readFile(path.join(OUT_DIR, 'index.html'), 'utf8');
  need(html.includes(`${BASE_PATH}assets/`), 'index.html does not reference the configured base path');
  const fallback = await fs.readFile(path.join(OUT_DIR, '404.html'), 'utf8');
  need(fallback === html, '404.html SPA fallback is not a copy of index.html');
  const backdrop = await fs.stat(path.join(OUT_DIR, 'backdrops', 'dawn.svg')).then(() => true).catch(() => false);
  need(backdrop, 'staticDirs (public) were not copied');

  const server = await startStaticServer();
  const port = server.address().port;
  try {
    const servedIndex = await postJson(server, `${BASE_PATH}index.json`);
    need(servedIndex.status === 200, `static index.json status ${servedIndex.status}`);
    need(JSON.parse(servedIndex.text).v === 5, 'served index.json is not the built index');
    const fallbackResponse = await postJson(server, `${BASE_PATH}story/anything`);
    need(fallbackResponse.status === 200 && fallbackResponse.text.includes('<div id="root">'), 'SPA fallback did not serve index.html');

    const { task, page } = await openSpace(ego);
    try {
      await installDiagnostics(page);
      const diag = createDiagnostics();
      const url = `http://127.0.0.1:${port}${BASE_PATH}?path=/story/csf-status-badge--default&mode=dom&nav=0`;
      await gotoReady(page, url, { settle: 2500 });
      await collectDiagnostics(page, diag);
      const data = await page.evaluate(() => ({
        instances: window.__scLayout.instances.length,
        storyIds: [...new Set(window.__scLayout.instances.map((inst) => inst.storyId))],
        variants: [...new Set(window.__scLayout.instances.map((inst) => inst.variantId))],
        indexStories: window.__scIndex.length,
        mainBase: window.__scMainConfig?.base ?? null,
        hrefs: window.__scGetStoryHrefs?.({ id: 'csf-status-badge--default' }) ?? null,
      }));
      await page.screenshot({ path: `${DIR}deep-link.png` });
      need(data.storyIds.length === 1 && data.storyIds[0] === 'csf/csf-status-badge', `deep link instances: ${JSON.stringify(data.storyIds)}`);
      // CSF の variant id は export 名（`Default`）。index id だけが slug で `--default` になる。
      need(data.variants.length === 1 && data.variants[0] === 'Default', `deep link variants: ${JSON.stringify(data.variants)}`);
      need(data.instances === 4, `deep link instance count: ${data.instances}`);
      need(data.mainBase === BASE_PATH, `main config base: ${data.mainBase}`);
      need(
        typeof data.hrefs?.storyHref === 'string' && data.hrefs.storyHref.includes(`/sb/?path=/story/csf-status-badge--default`),
        `getStoryHrefs base: ${JSON.stringify(data.hrefs)}`,
      );
      need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
      need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);
      await fs.writeFile(
        `${DIR}build-verify.json`,
        JSON.stringify({ at: new Date().toISOString(), summary, storyEntries: storyEntries.length, docsEntries: docsEntries.length, data, errors: diag.errors, extensionErrors: diag.extensionErrors, badResponses: diag.badResponses, failures, ok: failures.length === 0 }, null, 2),
      );
    } finally {
      await finish(task);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  console.log(JSON.stringify({ ok: failures.length === 0, summary, failures }, null, 2));
  return { ok: failures.length === 0 };
}