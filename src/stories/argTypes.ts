import type { ArgTypes } from './types';
import { isForbiddenKey, isPlainObject, mergeArgTypes, mergeRecords } from './parameters.ts';

export function normalizeArgTypes(value: unknown): ArgTypes {
  if (!isPlainObject(value)) return {};
  return mergeArgTypes(value as ArgTypes);
}

export function argTypeDefaults(argTypes: ArgTypes | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!argTypes) return out;
  for (const [key, argType] of Object.entries(argTypes)) {
    if (isForbiddenKey(key) || !isPlainObject(argType)) continue;
    if ('defaultValue' in argType && argType.defaultValue !== undefined) out[key] = argType.defaultValue;
  }
  return out;
}

/**
 * args の優先順位を 1 か所に閉じ込める。
 * argTypes.defaultValue < preview.args < meta.args < variant.args（props）< runtime。
 */
export function resolveArgs(
  argTypes: ArgTypes | undefined,
  previewArgs: Record<string, unknown> | undefined,
  metaArgs: Record<string, unknown> | undefined,
  variantArgs: Record<string, unknown> | undefined,
  runtimeArgs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  return mergeRecords(argTypeDefaults(argTypes), previewArgs, metaArgs, variantArgs, runtimeArgs);
}
