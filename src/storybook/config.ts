import path from 'node:path';

/** `.storybook/main.ts` のうち StoryCanvas が解釈する部分。 */
export interface RefConfig {
  title?: string;
  url: string;
  expanded?: boolean;
}

export interface MainConfigInput {
  stories?: string[];
  staticDirs?: string[];
  addons?: string[];
  refs?: Record<string, RefConfig>;
  docs?: { autodocs?: boolean | 'tag' };
  base?: string;
  framework?: string | { name: string };
  viteFinal?: (config: any, options: { configType: 'DEVELOPMENT' | 'PRODUCTION' }) => any | Promise<any>;
}

/** Storybook 8 の既定に合わせた story glob。config 相対。 */
export const DEFAULT_STORY_GLOBS = ['../src/stories/**/*.story.tsx', '../src/stories/**/*.stories.tsx'];

export interface NormalizedMainConfig {
  /** config 相対の元パターン。 */
  stories: string[];
  /** root 相対（`/src/...`）の glob。 */
  storyGlobsNative: string[];
  storyGlobsCsf: string[];
  storyGlobsJson: string[];
  storyGlobsMdx: string[];
  /** 絶対パスの static dir。 */
  staticDirs: string[];
  refs: Record<string, RefConfig>;
  /** 常に `/` で始まり `/` で終わる。 */
  base: string;
  docsAutodocs: boolean | 'tag';
  /** 絶対パスの config dir。 */
  configDir: string;
  root: string;
}

export function normalizeBase(base: string | undefined): string {
  const raw = (base ?? '/').trim() || '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function toRootGlob(pattern: string, configDir: string, root: string): string {
  if (pattern.startsWith('/')) return pattern;
  const abs = path.resolve(configDir, pattern);
  const rel = path.relative(root, abs);
  return `/${rel.split(path.sep).join('/')}`;
}

function splitGlobs(globs: readonly string[]): { native: string[]; csf: string[]; json: string[]; mdx: string[] } {
  const native: string[] = [];
  const csf: string[] = [];
  const json: string[] = [];
  const mdx: string[] = [];
  for (const glob of globs) {
    if (glob.startsWith('!')) {
      for (const patterns of [native, csf, json, mdx]) patterns.push(glob);
    } else if (glob.includes('.stories.')) csf.push(glob);
    else if (glob.endsWith('.story.json')) json.push(glob);
    else if (glob.endsWith('.docs.mdx')) mdx.push(glob);
    else native.push(glob);
  }
  return { native, csf, json, mdx };
}

/**
 * main config を正規化する。Node（CLI build）と Vite の両方から呼べるよう
 * Vite へ依存しない。
 */
export function normalizeMainConfig(
  input: MainConfigInput | undefined,
  options: { configDir: string; root?: string; envBase?: string },
): NormalizedMainConfig {
  const root = options.root ?? process.cwd();
  const configDir = path.resolve(options.configDir);
  const stories = input?.stories ?? DEFAULT_STORY_GLOBS;
  const globs = stories.map((pattern) =>
    pattern.startsWith('!') ? `!${toRootGlob(pattern.slice(1), configDir, root)}` : toRootGlob(pattern, configDir, root),
  );
  const { native, csf, json, mdx } = splitGlobs(globs);
  const refs = { ...(input?.refs ?? {}) };
  const envRefs = process.env.SC_REFS_JSON;
  if (envRefs) {
    try {
      Object.assign(refs, JSON.parse(envRefs));
    } catch {
      console.warn('[storycanvas] SC_REFS_JSON is not valid JSON; ignored');
    }
  }
  const staticDirs = (input?.staticDirs ?? ['../public']).map((dir) => path.resolve(configDir, dir));
  return {
    stories: [...stories],
    storyGlobsNative: native,
    storyGlobsCsf: csf,
    storyGlobsJson: stories.length ? ['/src/stories/generated/*.story.json', ...json] : [],
    storyGlobsMdx: stories.length ? ['/src/**/*.docs.mdx', ...mdx] : [],
    staticDirs,
    refs,
    base: normalizeBase(options.envBase ?? process.env.SC_BASE ?? input?.base),
    docsAutodocs: input?.docs?.autodocs ?? 'tag',
    configDir,
    root,
  };
}

/** ブラウザへ渡す（関数を含まない）部分。 */
export interface PublicMainConfig {
  stories: string[];
  refs: Record<string, RefConfig>;
  base: string;
  docsAutodocs: boolean | 'tag';
}

export function publicMainConfig(config: NormalizedMainConfig): PublicMainConfig {
  return {
    stories: config.stories,
    refs: config.refs,
    base: config.base,
    docsAutodocs: config.docsAutodocs,
  };
}