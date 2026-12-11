import type { AgentElement } from '../canvas/adapter';

export const MAX_VIEW_NODES = 2000;
export const MAX_VIEW_BYTES = 512 * 1024;
export const MAX_TEXT = 120;

/** describe の出力をノード数・サイズで制限する。省略した場合は truncated を立てる。 */
export function capView(tree: readonly AgentElement[]): {
  view: AgentElement[];
  truncated: boolean;
  nodeCount: number;
} {
  let count = 0;
  let truncated = false;
  const walk = (nodes: readonly AgentElement[]): AgentElement[] => {
    const out: AgentElement[] = [];
    for (const n of nodes) {
      if (count >= MAX_VIEW_NODES) {
        truncated = true;
        break;
      }
      count++;
      const copy: AgentElement = {
        ...n,
        text: n.text && n.text.length > MAX_TEXT ? `${n.text.slice(0, MAX_TEXT)}…` : n.text,
      };
      if (n.children?.length) {
        copy.children = walk(n.children);
        if (copy.children.length < n.children.length) truncated = true;
      }
      out.push(copy);
    }
    return out;
  };
  let view = walk(tree);
  // フィールドの実バイト数は概算より大きいため、実測で超えたら浅いノードだけに落とす。
  if (JSON.stringify(view).length > MAX_VIEW_BYTES) {
    view = flatten(view)
      .slice(0, 500)
      .map((n) => ({ ...n, children: undefined }));
    truncated = true;
  }
  return { view, truncated, nodeCount: count };
}

export function flatten(tree: readonly AgentElement[], out: AgentElement[] = []): AgentElement[] {
  for (const n of tree) {
    out.push(n);
    if (n.children) flatten(n.children, out);
  }
  return out;
}