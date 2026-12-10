import { renderMarkup } from '../markup';
import { commentBlock, escapeAttr, escapeJsxText, indentLines, reactAttrName } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { storycanvasParams, variantComponentNames, variantExportNames } from './shared';

const jsxNote = (note: string, pad: string): string => `${pad}{/* ${note.replace(/\*\//g, '* /')} */}`;

function componentSource(model: ExportModel, name: string, variantId: string): string {
  const variant = model.variants.find((v) => v.id === variantId);
  if (!variant?.tree) return `function ${name}() {\n  return null;\n}`;
  const body = indentLines(
    renderMarkup(variant.tree, {
      style: 'react',
      attrName: reactAttrName,
      text: escapeJsxText,
      attrValue: escapeAttr,
      note: jsxNote,
      selfCloseVoid: true,
    }),
    2,
  );
  return [`function ${name}() {`, '  return (', body, '  );', '}'].join('\n');
}

export const reactAdapter: ExportAdapter = {
  id: 'react',
  label: 'React (CSF)',
  extension: '.stories.tsx',
  language: 'tsx',
  dependencies: [{ name: 'react', note: 'CSF（.stories.tsx）としてそのまま読み込める' }],
  validator: { id: 'esbuild-tsx', label: 'esbuild (tsx)' },
  files(model: ExportModel): ExportFile[] {
    const comps = variantComponentNames(model);
    const exports = variantExportNames(model);
    const captured = model.variants.filter((v) => v.tree);
    const lines: string[] = [];

    lines.push(commentBlock(model));
    lines.push('');
    for (const variant of captured) lines.push(componentSource(model, comps.get(variant.id)!, variant.id), '');

    lines.push(
      `function ${model.componentName}({ variant = ${JSON.stringify(model.variants[0]?.id ?? 'default')} }: { variant?: string }) {`,
      '  switch (variant) {',
    );
    for (const variant of captured) {
      lines.push(`    case ${JSON.stringify(variant.id)}:`, `      return <${comps.get(variant.id)} />;`);
    }
    lines.push('    default:', '      return null;', '  }', '}', '');

    lines.push('const meta = {');
    lines.push(`  title: ${JSON.stringify(model.title)},`);
    lines.push(`  component: ${model.componentName},`);
    lines.push(`  tags: ${JSON.stringify(model.tags)},`);
    lines.push(`  parameters: { storycanvas: ${JSON.stringify(storycanvasParams(model))} },`);
    lines.push('};');
    lines.push('');
    lines.push('export default meta;');
    lines.push('');

    for (const variant of model.variants) {
      const exportName = exports.get(variant.id)!;
      const params = variant.height === undefined ? {} : { height: variant.height };
      lines.push(`export const ${exportName} = {`);
      lines.push(`  name: ${JSON.stringify(variant.label)},`);
      lines.push(`  args: ${JSON.stringify(variant.args)},`);
      lines.push(`  tags: ${JSON.stringify(variant.tags)},`);
      lines.push(`  parameters: { storycanvas: ${JSON.stringify(params)} },`);
      lines.push(
        variant.tree
          ? `  render: () => <${comps.get(variant.id)} />,`
          : `  render: () => <${model.componentName} variant=${JSON.stringify(variant.id)} />,`,
      );
      lines.push('};');
      lines.push('');
    }

    return [
      {
        path: `${model.componentName}.stories.tsx`,
        content: `${lines.join('\n').trimEnd()}\n`,
        language: 'tsx',
      },
    ];
  },
};
