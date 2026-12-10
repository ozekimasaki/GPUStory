import type { ExportModel, ExportPropSpec, ExportPropType, ExportVariant, JsonValue } from './types';

const MAX_DEPTH = 6;

export function toJsonValue(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): JsonValue | undefined {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value as JsonValue;
  if (t === 'number') return Number.isFinite(value as number) ? (value as JsonValue) : undefined;
  if (t !== 'object') return undefined;
  if (value instanceof Date) return value.toISOString();
  const obj = value as object;
  if (seen.has(obj)) return undefined;
  if ('$$typeof' in obj || 'nodeType' in obj) return undefined;
  if (depth >= MAX_DEPTH) return undefined;
  seen.add(obj);
  if (Array.isArray(obj)) {
    const out: JsonValue[] = [];
    for (const item of obj) {
      const v = toJsonValue(item, depth + 1, seen);
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const out: Record<string, JsonValue> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const j = toJsonValue(v, depth + 1, seen);
    if (j !== undefined) out[k] = j;
  }
  return out;
}

/** variant の props を JSON 可能な args へ。落とした引数は notes に残す。 */
export function argsRecord(
  props: Record<string, unknown> | undefined,
  notes: string[],
  variantId: string,
): Record<string, JsonValue> {
  const args: Record<string, JsonValue> = {};
  const dropped: string[] = [];
  for (const [name, raw] of Object.entries(props ?? {})) {
    const value = toJsonValue(raw);
    if (value === undefined) dropped.push(name);
    else args[name] = value;
  }
  if (dropped.length) notes.push(`variant ${variantId}: JSON 化できない引数を除外 (${dropped.join(', ')})`);
  return args;
}

export function jsonType(value: JsonValue): ExportPropType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return t as ExportPropType;
  return 'object';
}

export function propSpecs(variants: readonly ExportVariant[]): ExportPropSpec[] {
  const map = new Map<string, { values: JsonValue[]; types: Set<ExportPropType> }>();
  for (const variant of variants) {
    for (const [name, value] of Object.entries(variant.args)) {
      const entry = map.get(name) ?? { values: [], types: new Set<ExportPropType>() };
      const type = jsonType(value);
      if (!entry.types.has(type)) {
        entry.types.add(type);
        entry.values.push(value);
      }
      map.set(name, entry);
    }
  }
  return [...map.entries()].map(([name, entry]) => ({
    name,
    type: entry.types.size === 1 ? [...entry.types][0] : 'unknown',
    values: entry.values,
  }));
}

export function styleString(styles: Record<string, string>): string {
  return Object.keys(styles)
    .map((k) => `${k}: ${styles[k]}`)
    .join('; ');
}

export function camelCss(name: string): string {
  if (name.startsWith('--')) return name;
  if (name.startsWith('-ms-')) return `ms${name.slice(4).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())}`;
  if (name.startsWith('-')) return name.slice(1).replace(/(^|-)([a-z])/g, (_, __, c: string) => c.toUpperCase());
  return name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

export function reactStyleEntries(styles: Record<string, string>): string {
  return Object.keys(styles)
    .map((key) => {
      const camel = camelCss(key);
      const id = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(camel) ? camel : JSON.stringify(camel);
      return `${id}: ${JSON.stringify(styles[key])}`;
    })
    .join(', ');
}

export function reactAttrName(name: string): string {
  if (name === 'class') return 'className';
  if (name === 'for') return 'htmlFor';
  if (name.startsWith('data-') || name.startsWith('aria-')) return name;
  return name.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase());
}

export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escapeAttr = (s: string): string => escapeHtml(s).replace(/"/g, '&quot;');
export const escapeJsxText = (s: string): string => escapeHtml(s).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
/** 属性値に `{` `}` を含むと式と解釈される形式（Vue / Svelte / Astro / Angular）用。 */
export const escapeAttrBraces = (s: string): string => escapeAttr(s).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
export const escapeTemplate = (s: string): string => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

/** Contract の文字列リテラル（`"` 区切り、許可されたエスケープのみ）。 */
export function contractString(s: string): string {
  let out = '"';
  for (const ch of s) {
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\t') out += '\\t';
    else if (ch === '`') out += '\\`';
    else if (ch === '$') out += '\\$';
    else {
      const code = ch.codePointAt(0) ?? 0;
      out += code < 0x20 || code === 0x7f ? `\\u{${code.toString(16)}}` : ch;
    }
  }
  return `${out}"`;
}

/** 長さ（px）は数値、それ以外は文字列リテラルにする。 */
export function contractStyleValue(value: string): string {
  const px = /^(-?)(\d+(?:\.\d+)?)px$/.exec(value);
  if (px) return `${px[1]}${px[2]}`;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return value;
  return contractString(value);
}

export function indentLines(text: string, depth: number, unit = '  '): string {
  const pad = unit.repeat(depth);
  return text
    .split('\n')
    .map((line) => (line.length ? pad + line : line))
    .join('\n');
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

const clip = (s: string, max = 80): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function headerLines(model: ExportModel): string[] {
  const lines = ['Generated by StoryCanvas export', `story: ${model.storyId} (${model.title})`, `component: ${model.componentName}`];
  if (model.source) lines.push(`source: ${model.source}`);
  if (model.description) lines.push(`description: ${oneLine(model.description)}`);
  if (model.tags.length) lines.push(`tags: ${model.tags.join(', ')}`);
  lines.push(`axes: themes=${model.axes.themes.join(',') || '-'} widths=${model.axes.widths.join(',') || '-'} locales=${model.axes.locales.join(',') || '-'}`);
  lines.push(`variants: ${model.variants.map((v) => v.id).join(', ')}`);
  for (const prop of model.props) {
    const values = prop.values.map((v) => clip(JSON.stringify(v))).join(' | ');
    lines.push(`prop ${prop.name}: ${prop.type} = ${values}`);
  }
  lines.push(`captured: ${model.capturedAt}`);
  for (const note of model.notes) lines.push(`note: ${oneLine(note)}`);
  return lines;
}

export function commentBlock(model: ExportModel, marker = '//'): string {
  return headerLines(model)
    .map((line) => `${marker} ${line}`)
    .join('\n');
}

export function storiesLiteral(model: ExportModel): string {
  const items = model.variants.map((v) => ({
    id: v.id,
    name: v.label,
    args: v.args,
    tags: v.tags,
    ...(v.height === undefined ? {} : { height: v.height }),
  }));
  return JSON.stringify(items, null, 2);
}

export function jsonLiteral(value: JsonValue): string {
  return JSON.stringify(value);
}
