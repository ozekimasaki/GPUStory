import { angularAdapter } from './adapters/angular';
import { astroAdapter } from './adapters/astro';
import { contractAdapter } from './adapters/contract';
import { htmlAdapter } from './adapters/html';
import { litAdapter } from './adapters/lit';
import { reactAdapter } from './adapters/react';
import { reactNativeAdapter } from './adapters/react-native';
import { solidAdapter } from './adapters/solid';
import { svelteAdapter } from './adapters/svelte';
import { vueAdapter } from './adapters/vue';
import { getExportAdapter, listExportAdapters, registerExportAdapter } from './registry';
import type { ExportAdapter, ExportDependency, ExportFile, ExportModel } from './types';

export type { JsonValue, ExportAdapter, ExportDependency, ExportFile, ExportModel, ExportNode, ExportPropSpec, ExportPropType, ExportVariant } from './types';
export { getExportAdapter, listExportAdapters, registerExportAdapter, unregisterExportAdapter } from './registry';
export { buildExportModel, collectDomInstances, CAPTURE_PROPS } from './capture';
export type { BuildOptions, ExportInstanceLike } from './capture';
export { buildStaticExportModel } from './static';
export type { ExportMode, StaticBuildOptions, StaticStoryInput } from './static';

/** 登録順 = UI の並び順。先頭が既定。 */
const BUILTIN_ADAPTERS: ExportAdapter[] = [
  reactAdapter,
  vueAdapter,
  svelteAdapter,
  astroAdapter,
  htmlAdapter,
  contractAdapter,
  reactNativeAdapter,
  litAdapter,
  solidAdapter,
  angularAdapter,
];

for (const adapter of BUILTIN_ADAPTERS) registerExportAdapter(adapter);

export const DEFAULT_EXPORT_FORMAT = 'react';

export function generateExport(model: ExportModel, formatId: string): ExportFile[] {
  const adapter = getExportAdapter(formatId);
  if (!adapter) throw new Error(`未登録のエクスポート形式: ${formatId}`);
  return adapter.files(model);
}

export interface ExportFormatInfo {
  id: string;
  label: string;
  extension: string;
  language: string;
  validator: string;
  dependencies: ExportDependency[];
}

export function listExportFormats(): ExportFormatInfo[] {
  return listExportAdapters().map((a) => ({
    id: a.id,
    label: a.label,
    extension: a.extension,
    language: a.language,
    validator: a.validator.label,
    dependencies: a.dependencies,
  }));
}

import type { StoryMeta } from '../stories/types';
import { buildExportModel } from './capture';
import type { BuildOptions, ExportInstanceLike } from './capture';
import { buildStaticExportModel } from './static';
import type { ExportMode } from './static';

export interface StoryCanvasExportHook {
  formats(): ExportFormatInfo[];
  generate(model: ExportModel, formatId: string): ExportFile[];
  build(storyId: string, mode?: ExportMode): ExportModel;
  registerProvider(provider: ExportProvider): void;
}

/** ページのストーリー registry / レイアウトへの読み取り専用の橋渡し。App が登録する。 */
export interface ExportProvider {
  stories(): readonly StoryMeta[];
  instances(): readonly ExportInstanceLike[];
  buildOptions?(): BuildOptions | undefined;
}

let provider: ExportProvider | null = null;

export function registerExportProvider(next: ExportProvider | null): void {
  provider = next;
}

export function buildModelFor(storyId: string, mode: ExportMode = 'auto'): ExportModel {
  if (!provider) throw new Error('export provider が未登録です（アプリの起動を待ってください）');
  const meta = provider.stories().find((s) => s.id === storyId);
  if (!meta) throw new Error(`story ${storyId} が見つかりません`);
  const rendered = provider.instances().some((i) => i.storyId === storyId);
  const resolved = mode === 'auto' ? (rendered ? 'live' : 'static') : mode;
  if (resolved === 'live') return buildExportModel(meta, provider.instances(), provider.buildOptions?.());
  return buildStaticExportModel(meta, { now: provider.buildOptions?.()?.now });
}

declare global {
  interface Window {
    __scExport?: StoryCanvasExportHook;
  }
}

if (typeof window !== 'undefined') {
  window.__scExport = {
    formats: listExportFormats,
    generate: generateExport,
    build: buildModelFor,
    registerProvider: registerExportProvider,
  };
}
