import { escapeAttr, escapeHtml, reactStyleEntries, styleString } from './serialize';
import type { ExportNode } from './types';

export const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

export interface MarkupOptions {
  style: 'css' | 'react' | 'none';
  attrName?: (name: string) => string;
  text?: (s: string) => string;
  attrValue?: (s: string) => string;
  /** 省略時は HTML コメント。`null` を返すと注記を出さない。 */
  note?: (note: string, pad: string) => string | null;
  selfCloseVoid?: boolean;
  indent?: string;
  tagName?: (node: ExportNode) => string;
  /** エスケープせずにそのまま出す属性（`v-if="…"` など）。 */
  rawAttrs?: (node: ExportNode) => string[];
  /** 出力しないノード（SVG など）。 */
  skip?: (node: ExportNode) => boolean;
}

export function renderMarkup(node: ExportNode, opts: MarkupOptions, depth = 0): string {
  const unit = opts.indent ?? '  ';
  const pad = unit.repeat(depth);
  const text = opts.text ?? escapeHtml;
  const attrValue = opts.attrValue ?? escapeAttr;
  const note = opts.note ?? ((n: string, p: string) => `${p}<!-- ${escapeHtml(n)} -->`);

  if (node.tag === '#text') return `${pad}${text(node.text ?? '')}`;
  if (opts.skip?.(node)) return '';

  const lines: string[] = [];
  if (node.note) {
    const rendered = note(node.note, pad);
    if (rendered) lines.push(rendered);
  }

  const tag = opts.tagName ? opts.tagName(node) : node.tag;
  const parts: string[] = [];
  for (const name of Object.keys(node.attrs).sort()) {
    parts.push(`${opts.attrName ? opts.attrName(name) : name}="${attrValue(node.attrs[name])}"`);
  }
  if (opts.rawAttrs) parts.push(...opts.rawAttrs(node));
  if (opts.style === 'css') {
    const css = styleString(node.styles);
    if (css) parts.push(`style="${attrValue(css)}"`);
  } else if (opts.style === 'react') {
    const entries = reactStyleEntries(node.styles);
    if (entries) parts.push(`style={{ ${entries} }}`);
  }

  const open = `${pad}<${tag}${parts.length ? ` ${parts.join(' ')}` : ''}`;
  const children = node.children.filter((child) => !(opts.skip?.(child) && child.tag !== '#text'));

  if (VOID_TAGS.has(tag)) {
    lines.push(`${open}${opts.selfCloseVoid ? ' />' : '>'}`);
    return lines.join('\n');
  }
  if (children.length === 0) {
    lines.push(`${open}></${tag}>`);
    return lines.join('\n');
  }
  if (children.length === 1 && children[0].tag === '#text') {
    lines.push(`${open}>${text(children[0].text ?? '')}</${tag}>`);
    return lines.join('\n');
  }
  lines.push(`${open}>`);
  for (const child of children) {
    const rendered = renderMarkup(child, opts, depth + 1);
    if (rendered) lines.push(rendered);
  }
  lines.push(`${pad}</${tag}>`);
  return lines.join('\n');
}
