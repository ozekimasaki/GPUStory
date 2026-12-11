/** Docs の Source / MDX frontmatter 用のソースユーティリティ。 */

export interface MdxFrontmatter {
  title?: string;
  [key: string]: string | undefined;
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    return v.slice(1, -1);
  }
  return v;
}

/** 先頭の `---` ブロックを簡易 YAML（key: value）として読む。MDX 本体はそのまま返す。 */
export function splitFrontmatter(source: string): { frontmatter: MdxFrontmatter; body: string } {
  const normalized = source.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return { frontmatter: {}, body: normalized };
  const end = normalized.indexOf('\n---', 3);
  if (end === -1) return { frontmatter: {}, body: normalized };
  const header = normalized.slice(4, end);
  const body = normalized.slice(end + 4).replace(/^\n{1,2}/, '');
  const frontmatter: MdxFrontmatter = {};
  for (const line of header.split('\n')) {
    const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (match) frontmatter[match[1]] = unquote(match[2]);
  }
  return { frontmatter, body };
}

const EXPORT_PATTERNS = [
  (name: string) =>
    new RegExp(`\\bexport\\s+(?:async\\s+)?(?:const|let|var)\\s+${name}\\b[^=]*=\\s*`),
  (name: string) => new RegExp(`\\bexport\\s+(?:async\\s+)?function\\s*\\*?\\s*${name}\\b[^{]*`),
];

function matchBlockEnd(source: string, start: number): number {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const c = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if (c === '{' || c === '(' || c === '[') depth += 1;
    else if (c === '}' || c === ')' || c === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * CSF ソースから export 1 件の定義を切り出す。
 * `export const X = {...}` / `export function X(...) {...}` を対象にし、見つからなければ null。
 */
function findTopLevelOpener(source: string, from: number): number {
  let quote: string | null = null;
  let escaped = false;
  for (let i = from; i < source.length; i += 1) {
    const c = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if (c === '{' || c === '(') return i;
    // const の型注釈や `as Story` は値の前にある。`;` に当たったら諦める。
    if (c === ';') return -1;
  }
  return -1;
}

export function extractExportSource(source: string, name: string): string | null {
  const normalized = source.replace(/\r\n/g, '\n');
  for (const pattern of EXPORT_PATTERNS) {
    const match = pattern(name).exec(normalized);
    if (!match) continue;
    let from = match.index + match[0].length;
    for (let guard = 0; guard < 8; guard += 1) {
      const opener = findTopLevelOpener(normalized, from);
      if (opener === -1) break;
      const end = matchBlockEnd(normalized, opener);
      if (end === -1) break;
      // `(args) => ...` の引数部分は値ではないので、=> の後ろを値として読み直す。
      if (/^\s*=>/.test(normalized.slice(end))) {
        from = normalized.indexOf('=>', end) + 2;
        continue;
      }
      // `function X(...) { body }` の引数部分なら、本体の { まで含める。
      const brace = /^\s*\{/.exec(normalized.slice(end));
      if (brace) {
        const bodyStart = end + (brace[0]?.length ?? 0) - 1;
        const bodyEnd = matchBlockEnd(normalized, bodyStart);
        if (bodyEnd !== -1) return normalized.slice(match.index, bodyEnd).trim();
      }
      return normalized.slice(match.index, end).trim();
    }
  }
  return null;
}
