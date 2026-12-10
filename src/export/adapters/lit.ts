import { renderMarkup } from '../markup';
import { commentBlock, escapeAttr, escapeHtml, escapeTemplate, indentLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId, storySlug } from './shared';

const litText = (s: string): string => escapeTemplate(escapeHtml(s));
const litAttr = (s: string): string => escapeTemplate(escapeAttr(s));

export const litAdapter: ExportAdapter = {
  id: 'lit',
  label: 'Lit',
  extension: '.ts',
  language: 'ts',
  dependencies: [{ name: 'lit', note: 'LitElement + html テンプレート。プロパティは @property' }],
  validator: { id: 'esbuild-ts', label: 'esbuild (ts, decorators)' },
  files(model: ExportModel): ExportFile[] {
    const captured = model.variants.filter((v) => v.tree);
    const cases: string[] = [];
    for (const variant of captured) {
      const body = indentLines(
        renderMarkup(variant.tree!, {
          style: 'css',
          text: litText,
          attrValue: litAttr,
          note: () => null,
        }),
        4,
      );
      cases.push(`      case ${JSON.stringify(variant.id)}:`, '        return html`', body, '        `;');
    }

    const lines: string[] = [];
    lines.push(commentBlock(model));
    lines.push('');
    lines.push("import { LitElement, html, nothing } from 'lit';");
    lines.push("import { property } from 'lit/decorators.js';");
    lines.push('');
    lines.push(`export const stories = ${storiesLiteral(model)};`);
    lines.push('');
    lines.push(`export class ${model.componentName} extends LitElement {`);
    lines.push(`  @property({ type: String }) variant = ${JSON.stringify(firstVariantId(model))};`);
    lines.push('');
    lines.push('  override render() {');
    lines.push('    switch (this.variant) {');
    lines.push(...cases);
    lines.push('      default:');
    lines.push('        return nothing;');
    lines.push('    }');
    lines.push('  }');
    lines.push('}');
    lines.push('');
    lines.push(`customElements.define('sc-${storySlug(model)}', ${model.componentName});`);
    lines.push('');

    return [{ path: `${storySlug(model)}.ts`, content: lines.join('\n'), language: 'ts' }];
  },
};
