import { renderMarkup } from '../markup';
import { commentBlock, escapeAttrBraces, escapeJsxText, indentLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId } from './shared';

const singleQuoted = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export const svelteAdapter: ExportAdapter = {
  id: 'svelte',
  label: 'Svelte',
  extension: '.svelte',
  language: 'svelte',
  dependencies: [{ name: 'svelte', note: 'Svelte 5（runes）。stories は `<script module>` から export' }],
  validator: { id: 'svelte', label: 'svelte/compiler' },
  files(model: ExportModel): ExportFile[] {
    const blocks: string[] = [];
    for (const variant of model.variants) {
      if (!variant.tree) continue;
      const body = indentLines(
        renderMarkup(variant.tree, { style: 'css', text: escapeJsxText, attrValue: escapeAttrBraces }),
        1,
      );
      blocks.push(`{#if variant === ${singleQuoted(variant.id)}}`, body, '{/if}', '');
    }
    if (blocks.length === 0) blocks.push('<p data-sc-empty="true">no captured variant</p>', '');

    const content = [
      '<script module>',
      indentLines(commentBlock(model), 1),
      indentLines(`export const stories = ${storiesLiteral(model)};`, 1),
      '</script>',
      '',
      '<script>',
      indentLines(`let { variant = ${singleQuoted(firstVariantId(model))} } = $props();`, 1),
      '</script>',
      '',
      blocks.join('\n').trimEnd(),
      '',
    ].join('\n');

    return [{ path: `${model.componentName}.svelte`, content, language: 'svelte' }];
  },
};
