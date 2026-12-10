import { renderMarkup } from '../markup';
import { commentBlock, escapeAttrBraces, escapeJsxText, indentLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId } from './shared';

const singleQuoted = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export const vueAdapter: ExportAdapter = {
  id: 'vue',
  label: 'Vue (SFC)',
  extension: '.vue',
  language: 'vue',
  dependencies: [{ name: 'vue', note: 'SFC。`<script setup>` + `<template>`、stories は通常 script から export' }],
  validator: { id: 'vue-sfc', label: '@vue/compiler-sfc' },
  files(model: ExportModel): ExportFile[] {
    const blocks: string[] = [];
    for (const variant of model.variants) {
      if (!variant.tree) continue;
      const root = variant.tree;
      const condition = `props.variant === ${singleQuoted(variant.id)}`;
      blocks.push(
        indentLines(
          renderMarkup(root, {
            style: 'css',
            text: escapeJsxText,
            attrValue: escapeAttrBraces,
            rawAttrs: (node) => (node === root ? [`v-if="${condition}"`] : []),
          }),
          1,
        ),
      );
    }
    if (blocks.length === 0) blocks.push('  <p data-sc-empty="true">no captured variant</p>');

    const content = [
      '<script lang="ts">',
      commentBlock(model),
      `export const stories = ${storiesLiteral(model)};`,
      '</script>',
      '',
      '<script setup lang="ts">',
      `const props = withDefaults(defineProps<{ variant?: string }>(), { variant: ${JSON.stringify(firstVariantId(model))} });`,
      '</script>',
      '',
      '<template>',
      blocks.join('\n'),
      '</template>',
      '',
    ].join('\n');

    return [{ path: `${model.componentName}.vue`, content, language: 'vue' }];
  },
};
