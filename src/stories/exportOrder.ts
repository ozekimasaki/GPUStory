/**
 * ESM namespace のキーは仕様上ソートされるため、CSF の定義順はソースから取る。
 * Storybook の indexer と同じく export の出現順を採用する。
 */
export function exportOrderOf(source: string): string[] {
  const order: Array<{ at: number; names: string[] }> = [];
  const decl = /\bexport\s+(?:(?:async\s+)?function\s*\*?\s*|const\s+|let\s+|var\s+|class\s+)([A-Za-z_$][\w$]*)/g;
  const list = /\bexport\s*\{([^}]*)\}/g;
  for (const m of source.matchAll(decl)) order.push({ at: m.index ?? 0, names: [m[1]] });
  for (const m of source.matchAll(list)) {
    const names = m[1]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const alias = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(part);
        return alias ? alias[1] : part;
      });
    order.push({ at: m.index ?? 0, names });
  }
  order.sort((a, b) => a.at - b.at);
  return order.flatMap((item) => item.names);
}
