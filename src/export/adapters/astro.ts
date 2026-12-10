import { renderMarkup } from '../markup';
import { commentBlock, escapeAttrBraces, escapeJsxText, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId } from './shared';

const singleQuoted = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export const astroAdapter: ExportAdapter = {
  id: 'astro',
  label: 'Astro',
  extension: '.astro',
  language: 'astro',
  dependencies: [{ name: 'astro', note: 'frontmatter + template。stories は frontmatter から export' }],
  validator: { id: 'astro', label: '@astrojs/compiler' },
  files(model: ExportModel): ExportFile[] {
    const blocks: string[] = [];
    for (const variant of model.variants) {
      if (!variant.tree) continue;
      const root = variant.tree;
      blocks.push(
        renderMarkup(root, {
          style: 'css',
          text: escapeJsxText,
          attrValue: escapeAttrBraces,
          rawAttrs: (node) => (node === root ? [`hidden={variant !== ${singleQuoted(variant.id)}}`] : []),
        }),
      );
    }
    if (blocks.length === 0) blocks.push('<p data-sc-empty="true">no captured variant</p>');

    const content = [
      '---',
      commentBlock(model),
      `export const stories = ${storiesLiteral(model)};`,
      `const { variant = ${singleQuoted(firstVariantId(model))} } = Astro.props;`,
      '---',
      '',
      blocks.join('\n'),
      '',
    ].join('\n');

    return [{ path: `${model.componentName}.astro`, content, language: 'astro' }];
  },
};
