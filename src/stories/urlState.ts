import type { StoryIndexEntry } from './storyIndex.ts';
import { isForbiddenKey, isPlainObject } from './parameters.ts';
import { isoDate } from './controls.ts';

export const AXIS_GLOBALS: readonly string[] = ['theme', 'width', 'locale'];

type PathPart = string | number;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** `/story/<id>`、`story/<id>`、`<id>` のどれも受ける。 */
export function normalizeStoryPath(raw: string): string {
  let value = safeDecode(raw.trim());
  const q = value.indexOf('?');
  if (q >= 0) value = value.slice(0, q);
  value = value.replace(/^\/+/, '');
  value = value.replace(/^(story|docs)\//, '');
  return value.replace(/\/+$/, '');
}

export function resolveStoryPath(index: readonly StoryIndexEntry[], raw: string | null | undefined): StoryIndexEntry | null {
  if (!raw) return null;
  const candidate = normalizeStoryPath(raw);
  if (!candidate) return null;
  const exact = index.find((entry) => entry.id === candidate);
  if (exact) return exact;
  const slash = index.find((entry) => `${entry.storyId}/${entry.variantId}` === candidate);
  if (slash) return slash;
  const dash = index.find((entry) => `${entry.storyId}--${entry.variantId}` === candidate);
  return dash ?? null;
}

export function storyPath(entry: StoryIndexEntry): string {
  return `/story/${entry.id}`;
}

/** 引用符・括弧・エスケープを考慮して区切りで切る。 */
function splitTopLevel(input: string, separator: string): string[] {
  const out: string[] = [];
  let start = 0;
  let quote: string | null = null;
  let escaped = false;
  let depth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const c = input[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote) {
      if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === '[' || c === '{' || c === '(') depth += 1;
    else if (c === ']' || c === '}' || c === ')') depth = Math.max(0, depth - 1);
    else if (c === separator && depth === 0) {
      out.push(input.slice(start, i));
      start = i + 1;
    }
  }
  out.push(input.slice(start));
  return out;
}

function firstTopLevel(input: string, separator: string): [string, string] | null {
  const parts = splitTopLevel(input, separator);
  if (parts.length < 2) return null;
  return [parts[0], parts.slice(1).join(separator)];
}

function parsePath(key: string): PathPart[] | null {
  const parts: PathPart[] = [];
  const re = /([^.[\]]+)|\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(key))) {
    if (match[1] !== undefined) parts.push(match[1]);
    else if (match[2] !== undefined) parts.push(Number(match[2]));
  }
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (typeof part === 'string' && isForbiddenKey(part)) return null;
  }
  return parts;
}

function setPath(root: Record<string, unknown>, parts: PathPart[], value: unknown): void {
  let node: Record<string, unknown> | unknown[] = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const next = parts[i + 1];
    const current = (node as Record<string | number, unknown>)[part];
    if (current === null || typeof current !== 'object') {
      (node as Record<string | number, unknown>)[part] = typeof next === 'number' ? [] : {};
    }
    node = (node as Record<string | number, unknown>)[part] as Record<string, unknown> | unknown[];
  }
  const last = parts[parts.length - 1];
  (node as Record<string | number, unknown>)[last] = value;
}

function unquoteSingle(raw: string): string {
  let out = '';
  for (let i = 1; i < raw.length - 1; i += 1) {
    const c = raw[i];
    if (c === '\\' && i + 1 < raw.length - 1) {
      const next = raw[i + 1];
      out += next === 'n' ? '\n' : next === 'r' ? '\r' : next === 't' ? '\t' : next;
      i += 1;
    } else {
      out += c;
    }
  }
  return out;
}

export function parseStoryValue(raw: string): unknown {
  const value = raw.trim();
  if (value === '!undefined') return undefined;
  if (value === '!null') return null;
  if (value === '!NaN') return Number.NaN;
  if (value === '!true') return true;
  if (value === '!false') return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return unquoteSingle(value);
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return unquoteSingle(value.replace(/^"|"$/g, "'"));
    }
  }
  if ((value.startsWith('{') && value.endsWith('}')) || (value.startsWith('[') && value.endsWith(']'))) {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }
  if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseAssignments(raw: string | null | undefined): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null;
  const out: Record<string, unknown> = {};
  for (const part of splitTopLevel(raw, ';')) {
    if (!part.trim()) continue;
    const pair = firstTopLevel(part, ':');
    if (!pair) continue;
    const key = pair[0].trim();
    if (!key) continue;
    const parts = parsePath(key);
    if (!parts) continue;
    setPath(out, parts, parseStoryValue(pair[1]));
  }
  return out;
}

export function parseArgsParam(raw: string | null | undefined): Record<string, unknown> | null {
  return parseAssignments(raw);
}

export function parseGlobalsParam(raw: string | null | undefined): Record<string, unknown> | null {
  return parseAssignments(raw);
}

function isSerializable(value: unknown, depth: number, seen: Set<object>): boolean {
  if (value === undefined) return depth === 0;
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return false;
  if (typeof value === 'number') return Number.isFinite(value) || Number.isNaN(value);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value !== 'object') return false;
  if ('$$typeof' in (value as Record<string, unknown>)) return false;
  if (seen.has(value)) return false;
  if (Array.isArray(value)) {
    seen.add(value);
    const ok = value.every((item) => isSerializable(item, depth + 1, seen));
    seen.delete(value);
    return ok;
  }
  if (!isPlainObject(value)) return false;
  seen.add(value);
  const ok = Object.entries(value).every(
    ([key, item]) => !isForbiddenKey(key) && isSerializable(item, depth + 1, seen),
  );
  seen.delete(value);
  return ok;
}

function serializeValue(value: unknown): string | null {
  if (value === undefined) return '!undefined';
  if (value === null) return '!null';
  if (typeof value === 'number' && Number.isNaN(value)) return '!NaN';
  if (value instanceof Date) {
    const day = isoDate(value);
    return day ? JSON.stringify(day) : null;
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value) || isPlainObject(value)) {
    return isSerializable(value, 1, new Set()) ? JSON.stringify(value) : null;
  }
  return null;
}

function buildAssignments(record: Record<string, unknown>, omit?: readonly string[]): string {
  const skip = new Set(omit ?? []);
  const entries: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (isForbiddenKey(key) || skip.has(key)) continue;
    const serialized = serializeValue(value);
    if (serialized === null) continue;
    entries.push(`${key}:${serialized}`);
  }
  return entries.join(';');
}

export function buildArgsParam(args: Record<string, unknown> | null | undefined): string {
  return args ? buildAssignments(args) : '';
}

export function buildGlobalsParam(
  globals: Record<string, unknown> | null | undefined,
  omit: readonly string[] = AXIS_GLOBALS,
): string {
  return globals ? buildAssignments(globals, omit) : '';
}
