/**
 * 描画済み DOM 無しで ExportModel を作る（静的モード）。
 *
 * 入力は JSON story の `staticSource`（markup + 初期 state + variant ごとの markup）。
 * `when` は初期 state で評価し、`bind` は初期値、`on` は出力に含めない。
 * 見た目はテーマトークン + タグごとの既定スタイルで近似する（live の計算済み CSS
 * とは一致しないため、差分は notes に残す）。
 */
import { ERROR_CODES } from '../core/errors.ts';
import { evalWhen } from '../scaffold/expr.ts';
import type { MarkupNode, StateScalar, StorySpecInput } from '../scaffold/spec.ts';
import type { StaticStorySource, StoryMeta } from '../stories/types';
import { kebabCase, pascalCase } from './naming';
import { argsRecord, propSpecs } from './serialize';
import type { ExportModel, ExportNode, ExportVariant } from './types';

export type ExportMode = 'auto' | 'live' | 'static';

export interface StaticStoryInput {
  id: string;
  title: string;
  description?: string;
  tags: readonly string[];
  sourcePath?: string;
  height: number;
  heightAt?: Record<number, number>;
  widths?: readonly number[];
  themes?: readonly ('light' | 'dark')[];
  variants: readonly {
    id: string;
    label: string;
    props?: Record<string, unknown>;
    tags?: readonly string[];
    height?: number;
    animated?: boolean;
  }[];
  staticSource?: StaticStorySource;
}

type Theme = 'light' | 'dark';

interface Tokens {
  background: string;
  foreground: string;
  mutedBackground: string;
  mutedForeground: string;
  border: string;
  primary: string;
  primaryForeground: string;
  radius: string;
}

/** `.sc-frame` / `.sc-frame-content` と同じ配色に揃える（light-dark の実値を固定）。 */
const TOKENS: Record<Theme, Tokens> = {
  light: {
    background: '#ffffff',
    foreground: '#18181b',
    mutedBackground: '#f4f4f5',
    mutedForeground: '#71717a',
    border: '#e4e4e7',
    primary: '#18181b',
    primaryForeground: '#fafafa',
    radius: '8px',
  },
  dark: {
    background: '#16161a',
    foreground: '#fafafa',
    mutedBackground: '#27272a',
    mutedForeground: '#a1a1aa',
    border: '#2c2c31',
    primary: '#fafafa',
    primaryForeground: '#18181b',
    radius: '8px',
  },
};

const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif';
const MONO_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const UNITLESS = new Set([
  'opacity', 'z-index', 'flex-grow', 'flex-shrink', 'order', 'line-height', 'font-weight', 'zoom', 'aspect-ratio',
]);

const ATTR_ALIASES: Record<string, string> = {
  className: 'class',
  htmlFor: 'for',
  readOnly: 'readonly',
  tabIndex: 'tabindex',
  defaultValue: 'value',
};

const MAX_DEPTH = 24;

function cssName(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function cssValue(prop: string, value: string | number): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return UNITLESS.has(prop) ? String(value) : `${value}px`;
  }
  return value;
}

function nodeStyles(node: MarkupNode, tokens: Tokens): Record<string, string> {
  const styles: Record<string, string> = { 'box-sizing': 'border-box' };
  const tag = node.tag;
  if (/^h[1-6]$/.test(tag) || ['p', 'span', 'div', 'li', 'label', 'figcaption', 'small', 'strong', 'em'].includes(tag)) {
    styles.color = tokens.foreground;
    styles['font-family'] = FONT_FAMILY;
    styles['line-height'] = '1.5';
  }
  if (tag === 'h1') Object.assign(styles, { 'font-size': '24px', 'font-weight': '600', margin: '0' });
  else if (tag === 'h2') Object.assign(styles, { 'font-size': '20px', 'font-weight': '600', margin: '0' });
  else if (tag === 'h3') Object.assign(styles, { 'font-size': '18px', 'font-weight': '600', margin: '0' });
  else if (/^h[4-6]$/.test(tag)) Object.assign(styles, { 'font-size': '16px', 'font-weight': '600', margin: '0' });
  else if (['p', 'span', 'div', 'label', 'li', 'figcaption'].includes(tag)) styles['font-size'] = '14px';
  else if (tag === 'small') styles['font-size'] = '12px';
  else if (tag === 'strong') styles['font-weight'] = '600';
  else if (tag === 'em') styles['font-style'] = 'italic';

  if (tag === 'a') {
    styles.color = tokens.foreground;
    styles['text-decoration-line'] = 'underline';
    styles['font-size'] = '14px';
  } else if (tag === 'button') {
    Object.assign(styles, {
      display: 'inline-flex',
      'align-items': 'center',
      'justify-content': 'center',
      gap: '6px',
      padding: '6px 12px',
      'border-radius': tokens.radius,
      border: `1px solid ${tokens.border}`,
      background: tokens.primary,
      color: tokens.primaryForeground,
      'font-family': FONT_FAMILY,
      'font-size': '14px',
      'font-weight': '500',
      'line-height': '1.5',
      cursor: 'pointer',
    });
  } else if (['input', 'textarea', 'select'].includes(tag)) {
    Object.assign(styles, {
      padding: '6px 8px',
      border: `1px solid ${tokens.border}`,
      'border-radius': tokens.radius,
      background: tokens.background,
      color: tokens.foreground,
      'font-family': FONT_FAMILY,
      'font-size': '14px',
    });
  } else if (tag === 'code' || tag === 'pre') {
    Object.assign(styles, {
      'font-family': MONO_FAMILY,
      'font-size': '12px',
      background: tokens.mutedBackground,
      color: tokens.foreground,
      'border-radius': '4px',
      padding: tag === 'pre' ? '8px' : '2px 4px',
      ...(tag === 'pre' ? { overflow: 'auto', margin: '0' } : {}),
    });
  } else if (tag === 'blockquote') {
    Object.assign(styles, {
      margin: '0',
      'padding-left': '12px',
      'border-left': `3px solid ${tokens.border}`,
      color: tokens.mutedForeground,
      'font-size': '14px',
    });
  } else if (tag === 'ul' || tag === 'ol') {
    Object.assign(styles, { margin: '0', 'padding-left': '20px' });
  } else if (tag === 'img') {
    Object.assign(styles, { 'max-width': '100%', height: 'auto' });
  } else if (tag === 'hr') {
    Object.assign(styles, { border: '0', 'border-top': `1px solid ${tokens.border}`, width: '100%', margin: '0' });
  } else if (tag === 'table') {
    Object.assign(styles, { 'border-collapse': 'collapse', 'font-size': '14px' });
  } else if (tag === 'td' || tag === 'th') {
    Object.assign(styles, { padding: '4px 8px', border: `1px solid ${tokens.border}`, 'font-size': '14px' });
  }
  return styles;
}

function attrsOf(node: MarkupNode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(node.attrs ?? {})) {
    const name = ATTR_ALIASES[key] ?? key;
    if (raw === false) continue;
    if (raw === true) {
      out[name] = '';
      continue;
    }
    out[name] = String(raw);
  }
  return out;
}

function aliasStyles(node: MarkupNode, tokens: Tokens): Record<string, string> {
  const styles = nodeStyles(node, tokens);
  for (const [rawName, rawValue] of Object.entries(node.style ?? {})) {
    const name = cssName(rawName);
    const value = cssValue(name, rawValue);
    if (value === null) continue;
    styles[name] = value;
  }
  return styles;
}

function buildNode(node: MarkupNode, state: Record<string, StateScalar>, tokens: Tokens, depth = 0): ExportNode | null {
  if (depth > MAX_DEPTH) return null;
  if (node.when && !evalWhen(node.when, state)) return null;
  const out: ExportNode = {
    tag: node.tag,
    attrs: attrsOf(node),
    styles: aliasStyles(node, tokens),
    children: [],
  };
  const bound = node.bind ? state[node.bind] : undefined;
  const text = bound !== undefined && bound !== null ? String(bound) : (node.text ?? '');
  if (text) out.children.push({ tag: '#text', attrs: {}, styles: {}, text, children: [] });
  for (const child of node.children ?? []) {
    const rendered = buildNode(child, state, tokens, depth + 1);
    if (rendered) out.children.push(rendered);
  }
  return out;
}

function hasInteractions(node: MarkupNode): boolean {
  if (node.on && Object.values(node.on).some((list) => Array.isArray(list) && list.length > 0)) return true;
  return (node.children ?? []).some(hasInteractions);
}

function disabled(message: string): Error {
  const error = new Error(message) as Error & { code?: string };
  error.code = ERROR_CODES.DISABLED;
  return error;
}

/** 検証済み StorySpecInput から static builder の入力を組み立てる（Node 側で使う）。 */
export function staticInputFromSpec(spec: StorySpecInput, sourcePath?: string): StaticStoryInput {
  const base = spec.markup ?? spec.variants[0]?.markup ?? { tag: 'div' };
  const variantMarkup: Record<string, MarkupNode> = {};
  for (const variant of spec.variants) variantMarkup[variant.id] = variant.markup ?? base;
  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    tags: ['generated', ...(spec.tags ?? [])],
    sourcePath,
    height: spec.height ?? 180,
    widths: spec.widths,
    themes: spec.themes,
    variants: spec.variants.map((variant) => ({
      id: variant.id,
      label: variant.label ?? variant.id,
      props: variant.props,
      tags: variant.tags,
      height: variant.height,
      animated: variant.animated === true,
    })),
    staticSource: { markup: base, state: spec.state, variants: variantMarkup },
  };
}

export interface StaticBuildOptions {
  theme?: Theme;
  now?: string;
}

/** StoryMeta / 仕様由来の入力から、DOM を使わず ExportModel を作る。 */
export function buildStaticExportModel(story: StaticStoryInput | StoryMeta, opts: StaticBuildOptions = {}): ExportModel {
  const source = story.staticSource;
  if (!source) {
    throw disabled('この story は静的 export に対応していません（JSON spec で作成した story のみ）');
  }
  const theme: Theme = opts.theme ?? story.themes?.[0] ?? 'light';
  const tokens = TOKENS[theme];
  const width = story.widths?.[0] ?? 800;
  const state = (source.state ?? {}) as Record<string, StateScalar>;
  const notes: string[] = [
    '静的モード: JSON spec の markup をテーマトークンで描画しました（live の計算済み CSS とは差が出ます）',
    `静的モード: when / bind は初期 state で評価しています（テーマ ${theme}）`,
  ];
  if (hasInteractions(source.markup)) {
    notes.push('静的モード: on の操作（event handler）は出力に含まれません');
  }
  const storySlug = kebabCase(story.id) || 'story';

  const variants: ExportVariant[] = story.variants.map((variant) => {
    const args = argsRecord(variant.props as Record<string, unknown> | undefined, notes, variant.id);
    const markup = source.variants?.[variant.id] ?? source.markup;
    const tree = buildNode(markup, state, tokens);
    const height = variant.height ?? story.heightAt?.[width] ?? story.height;
    if (tree) {
      tree.tag = 'div';
      tree.attrs = { ...tree.attrs, 'data-testid': `${storySlug}-${kebabCase(variant.id) || 'variant'}` };
      // フレームの内容領域（.sc-frame-content）に合わせた土台に、markup 側の指定を重ねる。
      tree.styles = {
        'box-sizing': 'border-box',
        width: '100%',
        'min-height': `${height}px`,
        display: 'flex',
        'flex-direction': 'column',
        gap: '12px',
        'justify-content': 'center',
        padding: '16px',
        background: tokens.background,
        color: tokens.foreground,
        'font-family': FONT_FAMILY,
        'font-size': '14px',
        'line-height': '1.5',
        ...tree.styles,
      };
    }
    return {
      id: variant.id,
      label: variant.label,
      args,
      tags: [...(variant.tags ?? [])],
      height,
      animated: variant.animated === true,
      axes: { theme, width, locale: 'default' },
      tree,
      ...(tree ? {} : { note: 'markup を構築できませんでした' }),
    };
  });

  return {
    storyId: story.id,
    title: story.title,
    componentName: pascalCase(story.title) || 'Component',
    description: story.description,
    tags: [...story.tags],
    source: story.sourcePath,
    mode: 'static',
    height: story.height,
    props: propSpecs(variants),
    variants,
    axes: { themes: [theme], widths: width ? [width] : [], locales: ['default'] },
    notes: [...new Set(notes)],
    capturedAt: opts.now ?? new Date().toISOString(),
  };
}
