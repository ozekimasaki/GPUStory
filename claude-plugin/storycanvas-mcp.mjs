#!/usr/bin/env node
// Claude プラグイン用の起動口。StoryCanvas リポジトリの mcp/server.mjs を探して読み込むだけ。
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [process.env.STORYCANVAS_REPO_DIR, path.resolve(here, '..'), process.cwd()];
const repo = candidates.find((dir) => dir && existsSync(path.join(dir, 'mcp', 'server.mjs')));

if (!repo) {
  process.stderr.write(
    'storycanvas: StoryCanvas のリポジトリが見つかりません。STORYCANVAS_REPO_DIR に mcp/server.mjs のあるディレクトリを指定してください。\n',
  );
  process.exit(1);
}

process.env.STORYCANVAS_REPO_DIR = repo;
await import(pathToFileURL(path.join(repo, 'mcp', 'server.mjs')).href);
