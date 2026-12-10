export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ExportNode {
  /** HTML タグ名は小文字、SVG 要素は元の表記（`linearGradient` など）。テキストノードは `#text`。 */
  tag: string;
  attrs: Record<string, string>;
  /** kebab-case の CSS プロパティ名 → 計算済み値。 */
  styles: Record<string, string>;
  text?: string;
  children: ExportNode[];
  /** SVG 要素とその子孫。 */
  svg?: boolean;
  /** 置換・省略の理由。 */
  note?: string;
}

export type ExportPropType = 'string' | 'number' | 'boolean' | 'null' | 'array' | 'object' | 'unknown';

export interface ExportPropSpec {
  name: string;
  type: ExportPropType;
  /** 観測した distinct 値（型ごとに 1 つ）。 */
  values: JsonValue[];
}

export interface ExportVariant {
  id: string;
  label: string;
  args: Record<string, JsonValue>;
  tags: string[];
  height?: number;
  animated?: boolean;
  axes: { theme: string; width: number; locale: string } | null;
  tree: ExportNode | null;
  note?: string;
}

export interface ExportModel {
  storyId: string;
  title: string;
  componentName: string;
  description?: string;
  tags: string[];
  source?: string;
  /** 構築元。live は描画済み DOM、static は JSON spec とテーマトークン。 */
  mode?: 'live' | 'static';
  /** ストーリー既定の高さ（px）。 */
  height: number;
  props: ExportPropSpec[];
  variants: ExportVariant[];
  axes: { themes: string[]; widths: number[]; locales: string[] };
  notes: string[];
  capturedAt: string;
}

export interface ExportFile {
  path: string;
  content: string;
  language: string;
  /** バリデータ向けのヒント（Angular の template など）。 */
  template?: string;
}

export interface ExportDependency {
  name: string;
  version?: string;
  note?: string;
}

export interface ExportAdapter {
  id: string;
  label: string;
  extension: string;
  language: string;
  dependencies: ExportDependency[];
  validator: { id: string; label: string };
  files(model: ExportModel): ExportFile[];
}
