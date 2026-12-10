import { renderMarkup } from '../markup';
import { commentBlock, escapeAttrBraces, escapeJsxText, escapeTemplate, indentLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId, storySlug } from './shared';

const ngText = (s: string): string => escapeTemplate(escapeJsxText(s));
const ngAttr = (s: string): string => escapeTemplate(escapeAttrBraces(s));

export const angularAdapter: ExportAdapter = {
  id: 'angular',
  label: 'Angular',
  extension: '.component.ts',
  language: 'ts',
  dependencies: [{ name: '@angular/core', note: 'standalone component。テンプレートは @if ブロック' }],
  validator: { id: 'angular', label: 'esbuild (ts, decorators) + @angular/compiler parseTemplate' },
  files(model: ExportModel): ExportFile[] {
    const captured = model.variants.filter((v) => v.tree);
    const rawBlocks: string[] = [];
    const escapedBlocks: string[] = [];
    for (const variant of captured) {
      const head = `@if (variant === ${JSON.stringify(variant.id)}) {`;
      const raw = indentLines(
        renderMarkup(variant.tree!, { style: 'css', text: escapeJsxText, attrValue: escapeAttrBraces, note: () => null }),
        1,
      );
      const escaped = indentLines(
        renderMarkup(variant.tree!, { style: 'css', text: ngText, attrValue: ngAttr, note: () => null }),
        1,
      );
      rawBlocks.push(head, raw, '}');
      escapedBlocks.push(head, escaped, '}');
    }
    if (rawBlocks.length === 0) {
      rawBlocks.push('<p data-sc-empty="true">no captured variant</p>');
      escapedBlocks.push('<p data-sc-empty="true">no captured variant</p>');
    }
    const template = rawBlocks.join('\n');
    const templateLiteral = escapedBlocks.join('\n');

    const lines: string[] = [];
    lines.push(commentBlock(model));
    lines.push('');
    lines.push("import { Component, Input } from '@angular/core';");
    lines.push('');
    lines.push(`export const stories = ${storiesLiteral(model)};`);
    lines.push('');
    lines.push('@Component({');
    lines.push(`  selector: 'sc-${storySlug(model)}',`);
    lines.push('  standalone: true,');
    lines.push('  template: `');
    lines.push(templateLiteral);
    lines.push('  `,');
    lines.push('  styles: [`:host { display: block; }`],');
    lines.push('})');
    lines.push(`export class ${model.componentName}Component {`);
    lines.push(`  @Input() variant = ${JSON.stringify(firstVariantId(model))};`);
    lines.push('}');
    lines.push('');

    return [
      {
        path: `${storySlug(model)}.component.ts`,
        content: lines.join('\n'),
        language: 'ts',
        template,
      },
    ];
  },
};
