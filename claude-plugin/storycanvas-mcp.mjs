#!/usr/bin/env node
// Claude プラグイン用の起動口。StoryCanvas リポジトリの mcp/server.mjs を探して読み込むだけ。
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [process.env.STORYCANVAS_REPO_DIR, path.resolve(here, '..'), process.cwd()];
let repo = candidates.find((dir) => dir && existsSync(path.join(dir, 'mcp', 'server.mjs')));
let installed = false;
if (!repo || !process.env.STORYCANVAS_REPO_DIR) {
  try {
    const require = createRequire(path.join(process.cwd(), 'package.json'));
    const dir = path.dirname(require.resolve('@ozekimasaki/storycanvas/package.json'));
    if (existsSync(path.join(dir, 'mcp', 'server.mjs'))) {
      repo ??= dir;
      installed = repo === dir && process.cwd() !== repo && !process.cwd().startsWith(repo + path.sep);
    }
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND' && error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
  }
}

if (!repo) {
  process.stderr.write(
    'storycanvas: StoryCanvas のリポジトリが見つかりません。STORYCANVAS_REPO_DIR に mcp/server.mjs のあるディレクトリを指定してください。\n',
  );
  process.exit(1);
}

process.env.STORYCANVAS_REPO_DIR ??= installed ? process.cwd() : repo;
await import(pathToFileURL(path.join(repo, 'mcp', 'server.mjs')).href);
