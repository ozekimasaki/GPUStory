import type { StoryMeta } from '../stories/types';
import { kebabCase, pascalCase } from './naming';
import { propSpecs, toJsonValue } from './serialize';
import type { ExportModel, ExportNode, ExportVariant, JsonValue } from './types';

const SKIP_TAGS = new Set(['script', 'style', 'link', 'meta', 'head', 'template', 'noscript', 'title', 'base']);
const PRESERVE_TEXT = new Set(['pre', 'code', 'textarea']);
const MAX_DEPTH = 32;

const ATTR_WHITELIST = new Set([
  'href', 'src', 'alt', 'title', 'type', 'value', 'placeholder', 'name', 'role', 'target', 'rel', 'for',
  'colspan', 'rowspan', 'min', 'max', 'step', 'rows', 'cols', 'poster', 'download', 'srcset', 'sizes', 'lang',
]);

const BOOL_ATTRS = ['disabled', 'checked', 'selected', 'required', 'readonly', 'multiple', 'hidden', 'open', 'autofocus'];

export const CAPTURE_PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left',
  'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'box-sizing',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
  'justify-content', 'align-items', 'align-self', 'align-content',
  'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'grid-column', 'grid-row',
  'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat',
  'color', 'opacity',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'box-shadow', 'outline', 'outline-offset',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
  'text-align', 'text-decoration-line', 'text-transform', 'white-space', 'text-overflow', 'vertical-align',
  'overflow-x', 'overflow-y', 'object-fit', 'object-position',
  'transform', 'transform-origin', 'transition', 'cursor', 'pointer-events', 'visibility', 'z-index',
  'list-style-type', 'list-style-position', 'aspect-ratio',
];

const INHERITED = new Set([
  'color', 'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing', 'line-height',
  'text-align', 'text-transform', 'white-space', 'visibility', 'cursor', 'pointer-events',
]);

/** ルートで親と同値でも残す「テキストの見た目」を決める継承プロパティ。 */
const ROOT_TEXT_CONTEXT = new Set([
  'color', 'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing', 'line-height',
  'text-align', 'text-transform', 'white-space',
]);

export interface ExportInstanceLike {
  key: string;
  storyId: string;
  variantId: string;
  theme: string;
  width: number;
  locale: string;
}

/** `data-sc-key`（`<storyId>/<variantId>/<theme>/<width>/<locale>`）から描画済みセルを拾う。 */
export function collectDomInstances(): ExportInstanceLike[] {
  const out: ExportInstanceLike[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-sc-key]')) {
    const key = el.dataset.scKey;
    if (!key) continue;
    const parts = key.split('/');
    if (parts.length < 5) continue;
    const locale = parts[parts.length - 1];
    const width = Number(parts[parts.length - 2]);
    const theme = parts[parts.length - 3];
    const variantId = parts[parts.length - 4];
    const storyId = parts.slice(0, parts.length - 4).join('/');
    if (!Number.isFinite(width)) continue;
    out.push({ key, storyId, variantId, theme, width, locale });
  }
  return out;
}

let probeHost: HTMLElement | null = null;
const probeCache = new Map<string, CSSStyleDeclaration>();

function probeStyle(tag: string): CSSStyleDeclaration {
  const key = tag.toLowerCase();
  const cached = probeCache.get(key);
  if (cached) return cached;
  if (!probeHost) {
    probeHost = document.createElement('div');
    probeHost.setAttribute('aria-hidden', 'true');
    probeHost.style.cssText =
      'position:fixed;left:-10000px;top:-10000px;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict';
    document.body.appendChild(probeHost);
  }
  const el = document.createElement(key === '#text' ? 'div' : key);
  probeHost.appendChild(el);
  const decl = getComputedStyle(el);
  probeCache.set(key, decl);
  return decl;
}

function disposeProbes(): void {
  probeHost?.remove();
  probeHost = null;
  probeCache.clear();
}

const collapse = (s: string): string => s.replace(/\s+/g, ' ');

function isSvg(el: Element): boolean {
  return el.namespaceURI === 'http://www.w3.org/2000/svg' || el.tagName.toLowerCase() === 'svg';
}

function captureAttrs(el: Element, svg: boolean): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const name of el.getAttributeNames()) {
    const lower = name.toLowerCase();
    if (lower === 'class' || lower === 'style') continue;
    if (svg || ATTR_WHITELIST.has(lower) || lower.startsWith('data-') || lower.startsWith('aria-')) {
      attrs[name] = el.getAttribute(name) ?? '';
    }
  }
  for (const name of BOOL_ATTRS) if (el.hasAttribute(name) && !(name in attrs)) attrs[name] = 'true';
  return attrs;
}

function captureStyles(el: Element, parentDecl: CSSStyleDeclaration | null, isRoot: boolean): Record<string, string> {
  const decl = getComputedStyle(el);
  const probe = probeStyle(el.tagName.toLowerCase());
  const styles: Record<string, string> = {};
  for (const prop of CAPTURE_PROPS) {
    const value = decl.getPropertyValue(prop).trim();
    if (!value) continue;
    if (INHERITED.has(prop)) {
      const parentValue = parentDecl?.getPropertyValue(prop).trim();
      // 子は親との差分だけを出す。ルートはテキスト文脈だけ残し、
      // シェル（.sc-frame-content の外側）から継承した値は落とす。
      if (parentDecl && value === parentValue && (!isRoot || !ROOT_TEXT_CONTEXT.has(prop))) continue;
    } else if (value === probe.getPropertyValue(prop).trim()) {
      continue;
    }
    if (prop === 'outline' && /(^|\s)none(\s|$)/.test(value)) continue;
    styles[prop] = value;
  }
  if (!styles.transform) delete styles['transform-origin'];
  return styles;
}

function captureElement(el: Element, parentDecl: CSSStyleDeclaration | null, depth: number, isRoot = false, inSvg = false): ExportNode | null {
  const svg = inSvg || isSvg(el);
  const tag = svg ? el.tagName : el.tagName.toLowerCase();
  if (!svg && SKIP_TAGS.has(tag)) return null;
  if (depth > MAX_DEPTH) return null;
  const node: ExportNode = {
    tag,
    attrs: captureAttrs(el, svg),
    styles: captureStyles(el, parentDecl, isRoot),
    children: [],
  };
  if (svg) node.svg = true;
  if (tag === 'img') {
    const img = el as HTMLImageElement;
    const src = img.currentSrc || img.src;
    if (src) node.attrs.src = src;
  }
  if (tag === 'canvas') {
    const url = snapshotCanvas(el as HTMLCanvasElement);
    node.tag = 'img';
    node.attrs = { ...node.attrs, alt: node.attrs.alt ?? '' };
    if (url) {
      node.attrs.src = url;
      node.note = 'canvas snapshot';
    } else {
      node.note = 'canvas snapshot unavailable';
    }
    return node;
  }
  const decl = getComputedStyle(el);
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const raw = child.nodeValue ?? '';
      const text = PRESERVE_TEXT.has(tag) ? raw : collapse(raw);
      if (text === '') continue;
      if (text.trim() === '' && el.children.length > 0) continue;
      node.children.push({ tag: '#text', attrs: {}, styles: {}, text, children: [] });
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const captured = captureElement(child as Element, decl, depth + 1, false, svg);
      if (captured) node.children.push(captured);
    }
  }
  return node;
}

function snapshotCanvas(canvas: HTMLCanvasElement): string | null {
  try {
    const url = canvas.toDataURL('image/png');
    return url.startsWith('data:image/png') && url.length > 128 ? url : null;
  } catch {
    return null;
  }
}

function pickInstance(list: readonly ExportInstanceLike[], variantId: string): ExportInstanceLike | null {
  const candidates = list.filter((i) => i.variantId === variantId);
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    if (a.theme !== b.theme) return a.theme === 'light' ? -1 : 1;
    if (a.width !== b.width) return a.width - b.width;
    return a.locale.localeCompare(b.locale);
  })[0];
}

function cellContent(key: string): { content: Element; parent: Element } | null {
  const el = document.querySelector<HTMLElement>(`[data-sc-key="${CSS.escape(key)}"]`);
  const content = el?.querySelector('.sc-frame-content') ?? null;
  if (!content) return null;
  return { content, parent: content.parentElement ?? content };
}

export interface BuildOptions {
  now?: string;
}

export function buildExportModel(
  meta: StoryMeta,
  instances: readonly ExportInstanceLike[],
  opts: BuildOptions = {},
): ExportModel {
  const notes: string[] = [];
  const mine = instances.filter((i) => i.storyId === meta.id);
  const widths = [...new Set(mine.map((i) => i.width))].sort((a, b) => a - b);
  const storySlug = kebabCase(meta.id) || 'story';
  const variants: ExportVariant[] = meta.variants.map((variant) => {
    const args: Record<string, JsonValue> = {};
    const dropped: string[] = [];
    for (const [name, raw] of Object.entries(variant.props ?? {})) {
      const value = toJsonValue(raw);
      if (value === undefined) dropped.push(name);
      else args[name] = value;
    }
    if (dropped.length) notes.push(`variant ${variant.id}: JSON 化できない引数を除外 (${dropped.join(', ')})`);

    const inst = pickInstance(mine, variant.id);
    let tree: ExportNode | null = null;
    let note: string | undefined;
    if (!inst) {
      note = 'このバリアントのセルが描画されていません';
    } else {
      const found = cellContent(inst.key);
      if (!found) note = 'セルが未描画（LOD プレースホルダ）';
      else {
        const captured = captureElement(found.content, getComputedStyle(found.parent), 0, true);
        if (captured) {
          captured.tag = 'div';
          captured.attrs = { ...captured.attrs, 'data-testid': `${storySlug}-${kebabCase(variant.id) || 'variant'}` };
          tree = captured;
        } else note = 'キャプチャ対象がありません';
      }
    }
    if (note) notes.push(`variant ${variant.id}: ${note}`);

    return {
      id: variant.id,
      label: variant.label,
      args,
      tags: [...(variant.tags ?? [])],
      height: variant.height ?? meta.heightAt?.[widths[0] ?? 0] ?? meta.height,
      animated: !!variant.animated,
      axes: inst ? { theme: inst.theme, width: inst.width, locale: inst.locale } : null,
      tree,
      note,
    };
  });
  disposeProbes();

  return {
    storyId: meta.id,
    title: meta.title,
    componentName: pascalCase(meta.title) || 'Component',
    description: meta.description,
    tags: [...meta.tags],
    source: meta.sourcePath,
    height: meta.height,
    props: propSpecs(variants),
    variants,
    axes: {
      themes: [...new Set(mine.map((i) => i.theme))],
      widths,
      locales: [...new Set(mine.map((i) => i.locale))],
    },
    notes,
    capturedAt: opts.now ?? new Date().toISOString(),
  };
}
