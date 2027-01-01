import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect, Plugin, ViteDevServer } from 'vite';
import { publicMainConfig, type NormalizedMainConfig } from '../src/storybook/config.ts';

export const MAIN_CONFIG_ID = 'virtual:sc-main-config';
export const STORY_FILES_ID = 'virtual:sc-story-files';

const RESOLVED_MAIN = `\0${MAIN_CONFIG_ID}`;
const RESOLVED_FILES = `\0${STORY_FILES_ID}`;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function indexMiddleware(server: ViteDevServer, base: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (url !== `${base}index.json`) return next();
    void server
      .ssrLoadModule(fileURLToPath(new URL('../src/stories/serverIndex.ts', import.meta.url)))
      .then((mod: Record<string, unknown>) => {
        const staticIndex = mod.staticIndex as () => unknown;
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
        res.end(JSON.stringify(staticIndex()));
      })
      .catch((error: unknown) => {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      });
  };
}

function staticMiddleware(config: NormalizedMainConfig, publicDir: string): Connect.NextHandleFunction | null {
  const dirs = config.staticDirs.filter((dir) => path.resolve(dir) !== path.resolve(publicDir));
  if (dirs.length === 0) return null;
  return (req, res, next) => {
    // staticDir の中身は base 直下に配られる（Storybook と同じ）。
    const pathname = decodeURIComponent((req.url ?? '').split('?')[0]);
    if (!pathname.startsWith(config.base)) return next();
    const url = `/${pathname.slice(config.base.length)}`;
    for (const dir of dirs) {
      const file = path.join(dir, url);
      if (!file.startsWith(dir + path.sep)) continue;
      void fs
        .stat(file)
        .then(async (stat) => {
          if (!stat.isFile()) return next();
          res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
          res.end(await fs.readFile(file));
        })
        .catch(() => next());
      return;
    }
    next();
  };
}

/**
 * `.storybook/main.ts` の stories / refs / base を virtual module として配り、
 * dev でも `/index.json` を SSR で生成する。
 */
export function mainConfigPlugin(config: NormalizedMainConfig): Plugin {
  const publicConfig = publicMainConfig(config);
  const preview = `/${path.relative(config.root, path.join(config.configDir, 'preview.{ts,tsx,js,jsx,mjs}')).split(path.sep).join('/')}`;
  const runtimeFiles = new Map<string, { name: string; patterns: string[]; options: string }>([
    ['virtual:sc-preview-files', { name: 'previewFiles', patterns: [preview], options: '{ eager: true }' }],
    ['virtual:sc-json-files', { name: 'jsonStoryFiles', patterns: config.storyGlobsJson, options: '{ eager: true }' }],
    ['virtual:sc-mdx-files', { name: 'mdxFiles', patterns: config.storyGlobsMdx, options: "{ eager: true, query: '?raw', import: 'default' }" }],
    ['virtual:sc-plugin-files', { name: 'externalPlugins', patterns: ['/src/plugins/external/*.plugin.tsx'], options: '{ eager: true }' }],
  ]);
  return {
    name: 'storycanvas-main-config',
    resolveId(id) {
      if (id === MAIN_CONFIG_ID) return RESOLVED_MAIN;
      if (id === STORY_FILES_ID) return RESOLVED_FILES;
      if (runtimeFiles.has(id)) return `\0${id}`;
      return null;
    },
    load(id) {
      if (id === RESOLVED_MAIN) {
        return `export default ${JSON.stringify(publicConfig)};`;
      }
      const runtime = id.startsWith('\0') ? runtimeFiles.get(id.slice(1)) : undefined;
      if (id === RESOLVED_FILES || runtime) {
        // virtual module は絶対 glob を渡し、key を root 相対へ揃える。
        const normalize = (constName: string, patterns: string[], options: string) => `
const ${constName}_raw = import.meta.glob(${JSON.stringify(patterns)}, { base: ${JSON.stringify(config.root)}, ${options.slice(1)});
export const ${constName} = Object.fromEntries(
  Object.entries(${constName}_raw).map(([key, value]) => [key.replace(/^(?:\\.\\.\\/)+/, '').replace(/^\\/+/, ''), value]),
);`;
        if (runtime) return normalize(runtime.name, runtime.patterns, runtime.options);
        return [
          normalize('nativeStoryFiles', config.storyGlobsNative, '{ eager: true }'),
          normalize('csfStoryFiles', config.storyGlobsCsf, '{ eager: true }'),
          normalize('csfRawStoryFiles', config.storyGlobsCsf, "{ eager: true, query: '?raw', import: 'default' }"),
        ].join('\n');
      }
      return null;
    },
    configureServer(server) {
      const statics = staticMiddleware(config, server.config.publicDir);
      // 先に静的ファイル、次に index.json。どちらも Vite の SPA fallback より前。
      if (statics) server.middlewares.use(statics);
      server.middlewares.use(indexMiddleware(server, config.base));
    },
    // dev サーバーがあるときだけ印を付ける。静的ビルドの index.html には入らないので、
    // ブラウザは `/__storycanvas` を叩かずに dev 専用機能を止められる（Storybook の
    // static build と同じく channel の無い環境で動く）。
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html;
      return {
        html,
        tags: [
          {
            tag: 'script',
            children: 'window.__STORYCANVAS_DEV_SERVER__=true;',
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}