import { kebabCase, pascalCase, safeIdent, uniqueName } from '../naming';
import type { ExportModel, ExportVariant } from '../types';

export function storySlug(model: ExportModel): string {
  return kebabCase(model.storyId) || 'story';
}

export function firstVariantId(model: ExportModel): string {
  return model.variants[0]?.id ?? 'default';
}

/** バリアントごとのコンポーネント名（`<Component><Variant>`）。 */
export function variantComponentNames(model: ExportModel): Map<string, string> {
  const used = new Set<string>([model.componentName]);
  const out = new Map<string, string>();
  for (const variant of model.variants) {
    out.set(variant.id, uniqueName(`${model.componentName}${pascalCase(variant.id) || 'Variant'}`, used));
  }
  return out;
}

/** CSF の export 名（PascalCase、識別子として安全）。 */
export function variantExportNames(model: ExportModel): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const variant of model.variants) {
    out.set(variant.id, uniqueName(safeIdent(pascalCase(variant.id) || 'Variant', 'Variant'), used));
  }
  return out;
}

export function capturedVariants(model: ExportModel): ExportVariant[] {
  return model.variants.filter((v) => v.tree !== null);
}

/** `<slug>-<variant>` 形式の testId。 */
export function variantTestId(model: ExportModel, variant: ExportVariant): string {
  return `${storySlug(model)}-${kebabCase(variant.id) || 'variant'}`;
}

export function storycanvasParams(model: ExportModel): Record<string, unknown> {
  const params: Record<string, unknown> = { height: model.height };
  if (model.axes.widths.length) params.widths = model.axes.widths;
  if (model.axes.themes.length) params.themes = model.axes.themes;
  if (model.axes.locales.length) params.locales = model.axes.locales;
  return params;
}
