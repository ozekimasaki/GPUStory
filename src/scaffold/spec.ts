/** 生成 story / component の入力 spec と検証。実行時に React へ依存しない。 */
export type MarkupAttrValue = string | number | boolean;

export interface MarkupNode {
  tag: string;
  attrs?: Record<string, MarkupAttrValue>;
  /** React の style と同じ camelCase。kebab-case も受け付けて正規化する。 */
  style?: Record<string, string | number>;
  text?: string;
  children?: MarkupNode[];
}

export interface StoryVariantInput {
  id: string;
  label?: string;
  props?: Record<string, unknown>;
  tags?: string[];
  height?: number;
  animated?: boolean;
  /** 省略時は story の markup を使う。 */
  markup?: MarkupNode;
}

export interface StorySpecInput {
  schemaVersion?: number;
  id: string;
  title: string;
  tags?: string[];
  description?: string;
  height?: number;
  widths?: number[];
  themes?: ('light' | 'dark')[];
  locales?: string[];
  backdrop?: 'gradient' | 'image';
  markup?: MarkupNode;
  variants: StoryVariantInput[];
}

export interface ComponentImport {
  source: string;
  names?: string[];
}

export interface ComponentPropInput {
  name: string;
  type?: 'string' | 'number' | 'boolean';
  default?: string | number | boolean;
}

export interface ComponentSpecInput {
  name: string;
  props?: ComponentPropInput[];
  imports?: ComponentImport[];
  markup: MarkupNode;
}

const TAGS = new Set([
  'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'section', 'article', 'header', 'footer', 'main', 'nav', 'aside',
  'ul', 'ol', 'li', 'a', 'button', 'input', 'textarea', 'select', 'option', 'label',
  'img', 'strong', 'em', 'small', 'code', 'pre', 'blockquote', 'hr', 'br',
  'table', 'thead', 'tbody', 'tr', 'td', 'th',
  'figure', 'figcaption',
]);

const ATTRS = new Set([
  'className', 'class', 'id', 'role', 'href', 'src', 'alt', 'title', 'type', 'name', 'value',
  'placeholder', 'disabled', 'checked', 'selected', 'required', 'readOnly', 'readonly',
  'min', 'max', 'step', 'rows', 'cols', 'htmlFor', 'for', 'target', 'rel', 'download',
  'tabIndex', 'aria-label', 'aria-hidden', 'aria-expanded', 'aria-controls',
]);

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr']);
const URL_ATTRS = new Set(['href', 'src']);
const MAX_DEPTH = 12;
const MAX_NODES = 300;
const MAX_TEXT = 4000;
const MAX_VARIANTS = 24;
const STORY_ID_RE = /^gen-[a-z0-9][a-z0-9-]{1,62}$/;
const VARIANT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const COMPONENT_NAME_RE = /^[A-Z][A-Za-z0-9]{0,63}$/;
const SAFE_URL_RE = /^(https?:|data:image\/|#|\/|\.\.?\/)/i;

export class ScaffoldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScaffoldError';
  }
}

function bad(message: string): never {
  throw new ScaffoldError(message);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function finiteNumber(v: unknown, label: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) bad(`${label} は数値で指定してください`);
  if (v < min || v > max) bad(`${label} は ${min}〜${max} の範囲で指定してください`);
  return v;
}

function checkUrl(value: string, label: string): void {
  if (!SAFE_URL_RE.test(value)) bad(`${label} に許可されない URL scheme があります: ${value.slice(0, 40)}`);
}

function validateMarkup(node: unknown, depth: number, counter: { nodes: number }, path: string): MarkupNode {
  if (!isRecord(node)) bad(`${path} は object で指定してください`);
  counter.nodes += 1;
  if (counter.nodes > MAX_NODES) bad(`markup のノード数が上限 ${MAX_NODES} を超えています`);
  if (depth > MAX_DEPTH) bad(`markup の深さが上限 ${MAX_DEPTH} を超えています`);
  const tag = typeof node.tag === 'string' ? node.tag.toLowerCase() : '';
  if (!TAGS.has(tag)) bad(`${path}.tag が許可されていません: ${String(node.tag)}`);

  const out: MarkupNode = { tag };
  if (node.attrs !== undefined) {
    if (!isRecord(node.attrs)) bad(`${path}.attrs は object で指定してください`);
    const attrs: Record<string, MarkupAttrValue> = {};
    for (const [rawName, value] of Object.entries(node.attrs)) {
      const name = rawName === 'for' ? 'htmlFor' : rawName === 'class' ? 'className' : rawName;
      if (/^on/i.test(name)) bad(`${path}.attrs.${rawName}: イベントハンドラは生成できません`);
      if (name === 'dangerouslySetInnerHTML' || name === 'ref' || name === 'key') bad(`${path}.attrs.${rawName} は使用できません`);
      if (!ATTRS.has(name) && !name.startsWith('data-') && !name.startsWith('aria-')) {
        bad(`${path}.attrs.${rawName} は許可されていません`);
      }
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        bad(`${path}.attrs.${rawName} は string / number / boolean で指定してください`);
      }
      if (URL_ATTRS.has(name) && typeof value === 'string') checkUrl(value, `${path}.attrs.${rawName}`);
      attrs[name] = value;
    }
    if (Object.keys(attrs).length) out.attrs = attrs;
  }
  if (node.style !== undefined) {
    if (!isRecord(node.style)) bad(`${path}.style は object で指定してください`);
    const style: Record<string, string | number> = {};
    for (const [rawKey, value] of Object.entries(node.style)) {
      if (typeof value !== 'string' && typeof value !== 'number') bad(`${path}.style.${rawKey} は string / number で指定してください`);
      const key = rawKey.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      if (key === 'dangerouslySetInnerHTML') bad(`${path}.style.${rawKey} は使用できません`);
      style[key] = value;
    }
    out.style = style;
  }
  if (node.text !== undefined) {
    if (typeof node.text !== 'string') bad(`${path}.text は string で指定してください`);
    if (node.text.length > MAX_TEXT) bad(`${path}.text が長すぎます（上限 ${MAX_TEXT} 文字）`);
    out.text = node.text;
  }
  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) bad(`${path}.children は配列で指定してください`);
    out.children = node.children.map((child, i) => validateMarkup(child, depth + 1, counter, `${path}.children[${i}]`));
  }
  return out;
}

function jsonSafe(value: unknown, label: string, depth = 0): unknown {
  if (depth > 6) bad(`${label} のネストが深すぎます`);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) bad(`${label} に有限でない数値があります`);
    return value;
  }
  if (Array.isArray(value)) return value.map((v, i) => jsonSafe(v, `${label}[${i}]`, depth + 1));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') bad(`${label} に危険なキーがあります`);
      out[k] = jsonSafe(v, `${label}.${k}`, depth + 1);
    }
    return out;
  }
  bad(`${label} は JSON で表現できる値にしてください`);
}

export function validateStorySpec(input: unknown): StorySpecInput {
  if (!isRecord(input)) bad('spec は object で指定してください');
  const id = typeof input.id === 'string' ? input.id : '';
  if (!STORY_ID_RE.test(id)) bad('story id は gen- で始まる英小文字・数字・ハイフン（2〜64 文字）にしてください');
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) bad('title が必要です');
  if (title.length > 120) bad('title が長すぎます（上限 120 文字）');

  if (!Array.isArray(input.variants) || input.variants.length === 0) bad('variants が 1 件以上必要です');
  if (input.variants.length > MAX_VARIANTS) bad(`variants は最大 ${MAX_VARIANTS} 件です`);

  const counter = { nodes: 0 };
  const baseMarkup = input.markup === undefined ? undefined : validateMarkup(input.markup, 0, counter, 'markup');
  const seen = new Set<string>();
  const variants = input.variants.map((raw, i): StoryVariantInput => {
    if (!isRecord(raw)) bad(`variants[${i}] は object で指定してください`);
    const vid = typeof raw.id === 'string' ? raw.id : '';
    if (!VARIANT_ID_RE.test(vid)) bad(`variants[${i}].id は英数字・ハイフン・アンダースコア（1〜64 文字）にしてください`);
    if (seen.has(vid)) bad(`variants の id が重複しています: ${vid}`);
    seen.add(vid);
    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : vid;
    if (label.length > 120) bad(`variants[${i}].label が長すぎます`);
    const out: StoryVariantInput = { id: vid, label };
    if (raw.props !== undefined) {
      if (!isRecord(raw.props)) bad(`variants[${i}].props は object で指定してください`);
      out.props = jsonSafe(raw.props, `variants[${i}].props`) as Record<string, unknown>;
    }
    if (raw.tags !== undefined) {
      if (!Array.isArray(raw.tags) || raw.tags.some((t) => typeof t !== 'string' || t.length > 40)) bad(`variants[${i}].tags は短い文字列の配列です`);
      out.tags = [...raw.tags] as string[];
    }
    if (raw.height !== undefined) out.height = finiteNumber(raw.height, `variants[${i}].height`, 40, 2000);
    if (raw.animated !== undefined) out.animated = raw.animated === true;
    if (raw.markup !== undefined) out.markup = validateMarkup(raw.markup, 0, counter, `variants[${i}].markup`);
    if (!out.markup && !baseMarkup) bad(`variants[${i}].markup も story の markup もありません`);
    return out;
  });

  const out: StorySpecInput = { id, title, variants };
  if (input.schemaVersion !== undefined) {
    if (input.schemaVersion !== 1) bad('schemaVersion は 1 のみ対応しています');
    out.schemaVersion = 1;
  }
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== 'string' || t.length > 40)) bad('tags は短い文字列の配列です');
    out.tags = [...input.tags] as string[];
  }
  if (input.description !== undefined) {
    if (typeof input.description !== 'string' || input.description.length > 2000) bad('description は 2000 文字以内の文字列です');
    out.description = input.description;
  }
  if (input.height !== undefined) out.height = finiteNumber(input.height, 'height', 40, 2000);
  if (input.widths !== undefined) {
    if (!Array.isArray(input.widths) || input.widths.length === 0 || input.widths.length > 8) bad('widths は 1〜8 件の配列です');
    out.widths = input.widths.map((w, i) => Math.round(finiteNumber(w, `widths[${i}]`, 120, 2400)));
  }
  if (input.themes !== undefined) {
    if (!Array.isArray(input.themes) || input.themes.length === 0 || input.themes.some((t) => t !== 'light' && t !== 'dark')) bad('themes は light / dark の配列です');
    out.themes = [...new Set(input.themes)] as ('light' | 'dark')[];
  }
  if (input.locales !== undefined) {
    if (!Array.isArray(input.locales) || input.locales.length === 0 || input.locales.length > 8 || input.locales.some((l) => typeof l !== 'string' || !/^[A-Za-z-]{2,12}$/.test(l))) {
      bad('locales は 1〜8 件の言語タグ配列です');
    }
    out.locales = [...new Set(input.locales)] as string[];
  }
  if (input.backdrop !== undefined) {
    if (input.backdrop !== 'gradient' && input.backdrop !== 'image') bad('backdrop は gradient / image です');
    out.backdrop = input.backdrop;
  }
  if (baseMarkup) out.markup = baseMarkup;
  return out;
}

export function validateComponentSpec(input: unknown): ComponentSpecInput {
  if (!isRecord(input)) bad('spec は object で指定してください');
  const name = typeof input.name === 'string' ? input.name : '';
  if (!COMPONENT_NAME_RE.test(name)) bad('component name は PascalCase（英大文字始まり）にしてください');
  const counter = { nodes: 0 };
  const markup = validateMarkup(input.markup, 0, counter, 'markup');
  const props: ComponentPropInput[] = [];
  if (input.props !== undefined) {
    if (!Array.isArray(input.props) || input.props.length > 16) bad('props は最大 16 件の配列です');
    for (const [i, raw] of input.props.entries()) {
      if (!isRecord(raw) || typeof raw.name !== 'string' || !/^[a-z][A-Za-z0-9]{0,39}$/.test(raw.name)) bad(`props[${i}].name は camelCase にしてください`);
      const type = raw.type === 'number' || raw.type === 'boolean' ? raw.type : 'string';
      const out: ComponentPropInput = { name: raw.name, type };
      if (raw.default !== undefined) {
        if (typeof raw.default !== 'string' && typeof raw.default !== 'number' && typeof raw.default !== 'boolean') bad(`props[${i}].default は string / number / boolean です`);
        out.default = raw.default;
      }
      props.push(out);
    }
  }
  const imports: ComponentImport[] = [];
  if (input.imports !== undefined) {
    if (!Array.isArray(input.imports) || input.imports.length > 8) bad('imports は最大 8 件の配列です');
    for (const [i, raw] of input.imports.entries()) {
      if (!isRecord(raw) || typeof raw.source !== 'string') bad(`imports[${i}].source が必要です`);
      const source = raw.source;
      const allowed = source === 'react' || source.startsWith('../../lib/') || source.startsWith('../../components/generated/');
      if (!allowed) bad(`imports[${i}].source は許可されていません: ${source}`);
      const names = raw.names === undefined ? [] : raw.names;
      if (!Array.isArray(names) || names.some((n) => typeof n !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(n))) bad(`imports[${i}].names は識別子の配列です`);
      imports.push({ source, names: names as string[] });
    }
  }
  return { name, markup, ...(props.length ? { props } : {}), ...(imports.length ? { imports } : {}) };
}

export function isVoidTag(tag: string): boolean {
  return VOID_TAGS.has(tag);
}
