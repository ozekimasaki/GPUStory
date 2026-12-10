import { createElement, type ReactNode } from 'react';
import type { MarkupAttrValue, MarkupNode } from '../scaffold/spec.ts';

const ATTR_ALIASES: Record<string, string> = { class: 'className', for: 'htmlFor' };

function styleObject(style: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
  if (!style) return undefined;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(style)) {
    // JSON spec は kebab-case も許すため camelCase へ寄せる（`--custom-prop` はそのまま）。
    out[key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = value;
  }
  return out;
}

function attrsOf(node: MarkupNode): Record<string, MarkupAttrValue | Record<string, string | number>> {
  const props: Record<string, MarkupAttrValue | Record<string, string | number>> = {};
  for (const [raw, value] of Object.entries(node.attrs ?? {})) {
    props[ATTR_ALIASES[raw] ?? raw] = value;
  }
  const style = styleObject(node.style);
  if (style && Object.keys(style).length > 0) props.style = style;
  return props;
}

function childrenOf(node: MarkupNode): ReactNode[] {
  const out: ReactNode[] = [];
  if (node.text) out.push(node.text);
  for (const [i, child] of (node.children ?? []).entries()) {
    out.push(createElement(SpecNode, { key: `${child.tag}-${i}`, node: child }));
  }
  return out;
}

function SpecNode({ node }: { node: MarkupNode }): ReactNode {
  const children = childrenOf(node);
  const props = { ...attrsOf(node), ...(children.length ? { children } : {}) };
  return createElement(node.tag, props);
}

/** JSON spec の markup を React 要素へ。実行時の検証は書き込み時（scaffold）で済ませている。 */
export function renderMarkup(node: MarkupNode): ReactNode {
  return createElement(SpecNode, { node });
}
