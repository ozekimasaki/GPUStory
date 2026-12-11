import type { ArgType } from './types';
import { isPlainObject } from './parameters.ts';

export type ControlKind =
  | 'boolean'
  | 'number'
  | 'range'
  | 'text'
  | 'select'
  | 'multi-select'
  | 'radio'
  | 'inline-radio'
  | 'check'
  | 'inline-check'
  | 'color'
  | 'date'
  | 'object'
  | 'file';

const KINDS: ReadonlySet<string> = new Set<ControlKind>([
  'boolean',
  'number',
  'range',
  'text',
  'select',
  'multi-select',
  'radio',
  'inline-radio',
  'check',
  'inline-check',
  'color',
  'date',
  'object',
  'file',
]);

export interface ResolvedControl {
  kind: ControlKind | null;
  options: readonly unknown[];
  labels: Record<string, string>;
  mapping: Record<string, unknown> | null;
  min?: number;
  max?: number;
  step?: number;
}

function asKind(value: unknown): ControlKind | null {
  return typeof value === 'string' && KINDS.has(value) ? (value as ControlKind) : null;
}

/**
 * Storybook の control 決定順: 明示 control → options → 値の型。
 * 関数は argTypes に control が無い限り操作対象にしない（args の関数は action 用）。
 */
export function resolveControl(argType: ArgType | undefined, value: unknown): ResolvedControl {
  const options = Array.isArray(argType?.options) ? [...(argType?.options ?? [])] : [];
  const labels = isPlainObject(argType?.labels) ? (argType?.labels as Record<string, string>) : {};
  const mapping = isPlainObject(argType?.mapping) ? (argType?.mapping as Record<string, unknown>) : null;
  const base: ResolvedControl = { kind: null, options, labels, mapping };

  const control = argType?.control;
  if (control === false) return base;
  let kind: ControlKind | null = null;
  if (typeof control === 'string') kind = asKind(control);
  else if (isPlainObject(control)) {
    kind = asKind((control as { type?: unknown }).type);
    const c = control as Record<string, unknown>;
    base.min = typeof c.min === 'number' ? c.min : undefined;
    base.max = typeof c.max === 'number' ? c.max : undefined;
    base.step = typeof c.step === 'number' ? c.step : undefined;
  }
  if (!kind && options.length > 0) kind = 'select';
  if (!kind) {
    const typeName = typeof argType?.type === 'string' ? argType.type : argType?.type?.name;
    if (typeName === 'enum' && options.length > 0) kind = 'select';
  }
  if (!kind) {
    if (typeof value === 'boolean') kind = 'boolean';
    else if (typeof value === 'number') kind = 'number';
    else if (typeof value === 'string') kind = 'text';
    else if (value instanceof Date) kind = 'date';
    else if (value instanceof File) kind = 'file';
    else if (Array.isArray(value) || isPlainObject(value)) kind = 'object';
  }
  base.kind = kind;
  return base;
}

function readPath(source: Record<string, unknown> | undefined, path: string): unknown {
  let node: unknown = source;
  for (const part of path.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

/** `if: { arg, truthy|eq|neq|exists }` または `{ global, ... }`。複数条件は AND。 */
export function controlVisible(
  argType: ArgType | undefined,
  args: Record<string, unknown>,
  globals: Record<string, unknown>,
): boolean {
  const rule = argType?.if;
  if (!isPlainObject(rule)) return true;
  const r = rule as Record<string, unknown>;
  const source = 'global' in r ? globals : args;
  const path = typeof r.global === 'string' ? r.global : typeof r.arg === 'string' ? r.arg : null;
  if (!path) return true;
  const value = readPath(source, path);
  if ('exists' in r) return (value !== undefined) === !!r.exists;
  if ('eq' in r) return value === r.eq;
  if ('neq' in r) return value !== r.neq;
  if ('truthy' in r) return !!value === !!r.truthy;
  return true;
}

export function argLabel(key: string, argType: ArgType | undefined): string {
  if (typeof argType?.name === 'string' && argType.name) return argType.name;
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function argDescription(argType: ArgType | undefined): string {
  return typeof argType?.description === 'string' ? argType.description : '';
}

export function argTableCategory(argType: ArgType | undefined): string {
  const table = isPlainObject(argType?.table) ? (argType?.table as Record<string, unknown>) : {};
  return typeof table.category === 'string' && table.category ? table.category : 'Arguments';
}

export function argTableHidden(argType: ArgType | undefined): boolean {
  const table = isPlainObject(argType?.table) ? (argType?.table as Record<string, unknown>) : {};
  return table.disable === true;
}

export function argDefaultSummary(argType: ArgType | undefined): string {
  const table = isPlainObject(argType?.table) ? (argType?.table as Record<string, unknown>) : {};
  const def = isPlainObject(table.defaultValue) ? (table.defaultValue as Record<string, unknown>) : null;
  return def && typeof def.summary === 'string' ? def.summary : '';
}

function matchOption(options: readonly unknown[], value: unknown): number {
  const index = options.findIndex((option) => Object.is(option, value));
  if (index !== -1) return index;
  // URL から戻った値は文字列になる。数値オプションを文字列で照合する。
  return options.findIndex((option) => String(option) === String(value));
}

export function optionIndex(options: readonly unknown[], value: unknown): number {
  return matchOption(options, value);
}

export function optionLabel(labels: Record<string, string>, value: unknown): string {
  return labels[String(value)] ?? String(value);
}

/**
 * control の生入力（option index / 文字列 / 数値文字列 / JSON）を args の値へ変換する。
 * 変換できない場合は `undefined` を返し、呼び出し側は更新しない。
 */
export function controlToArg(
  control: ResolvedControl,
  raw: unknown,
  options: { options?: readonly unknown[] } = {},
): unknown {
  const list = options.options ?? control.options;
  if (control.kind === 'select' || control.kind === 'radio' || control.kind === 'inline-radio') {
    const index = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return undefined;
    const chosen = list[index];
    return control.mapping && Object.prototype.hasOwnProperty.call(control.mapping, String(chosen))
      ? control.mapping[String(chosen)]
      : chosen;
  }
  if (control.kind === 'multi-select' || control.kind === 'check' || control.kind === 'inline-check') {
    const keys = Array.isArray(raw) ? raw : [];
    const out: unknown[] = [];
    for (const key of keys) {
      const index = typeof key === 'number' ? key : Number(key);
      if (!Number.isInteger(index) || index < 0 || index >= list.length) continue;
      const chosen = list[index];
      out.push(
        control.mapping && Object.prototype.hasOwnProperty.call(control.mapping, String(chosen))
          ? control.mapping[String(chosen)]
          : chosen,
      );
    }
    return out;
  }
  if (control.kind === 'number' || control.kind === 'range') {
    const value = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(value) ? value : undefined;
  }
  if (control.kind === 'boolean') return !!raw;
  if (control.kind === 'object') {
    if (typeof raw !== 'string') return undefined;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return undefined;
    }
  }
  if (control.kind === 'date') {
    if (typeof raw !== 'string' || !raw) return undefined;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    const value = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date(raw);
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (control.kind === 'file') {
    return raw instanceof File ? raw : undefined;
  }
  if (control.kind === 'color' || control.kind === 'text') {
    return typeof raw === 'string' ? raw : undefined;
  }
  return undefined;
}

/** URL へ戻すとき Date を ISO 文字列にする（Storybook の args 文字列と同じ扱い）。 */
/** Date をブラウザのローカル日付（YYYY-MM-DD）として返す。UTC 変換で日付がずれないようにする。 */
export function isoDate(value: unknown): string {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return '';
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Controls パネルに実際に出るキー（表で無効・条件で非表示・control 無しを除く）。 */
export function visibleControlKeys(
  argTypes: Record<string, ArgType> | undefined,
  args: Record<string, unknown>,
  globals: Record<string, unknown>,
): string[] {
  const out: string[] = [];
  for (const [key, argType] of Object.entries(argTypes ?? {})) {
    if (argTableHidden(argType)) continue;
    if (!controlVisible(argType, args, globals)) continue;
    if (!resolveControl(argType, args[key]).kind) continue;
    out.push(key);
  }
  return out;
}
