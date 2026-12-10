import { renderMarkup } from '../markup';
import { commentBlock, escapeAttr, escapeJsxText, indentLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId } from './shared';

const jsxNote = (note: string, pad: string): string => `${pad}{/* ${note.replace(/\*\//g, '* /')} */}`;

export const solidAdapter: ExportAdapter = {
  id: 'solid',
  label: 'SolidJS',
  extension: '.tsx',
  language: 'tsx',
  dependencies: [{ name: 'solid-js', note: 'createSignal / Show / For。React のフックは使わない' }],
  validator: { id: 'esbuild-tsx', label: 'esbuild (tsx) + solid-js 検査' },
  files(model: ExportModel): ExportFile[] {
    const captured = model.variants.filter((v) => v.tree);
    const shows: string[] = [];
    for (const variant of captured) {
      const body = indentLines(
        renderMarkup(variant.tree!, {
          style: 'css',
          text: escapeJsxText,
          attrValue: escapeAttr,
          note: jsxNote,
          selfCloseVoid: true,
        }),
        4,
      );
      shows.push(`      <Show when={variant() === ${JSON.stringify(variant.id)}}>`, body, '      </Show>');
    }
    if (shows.length === 0) shows.push('      <p data-sc-empty="true">no captured variant</p>');

    const lines: string[] = [];
    lines.push(commentBlock(model));
    lines.push('');
    lines.push("import { For, Show, createSignal } from 'solid-js';");
    lines.push('');
    lines.push(`export const stories = ${storiesLiteral(model)};`);
    lines.push('');
    lines.push(`export function ${model.componentName}(props: { variant?: string }) {`);
    lines.push(`  const [variant, setVariant] = createSignal(props.variant ?? ${JSON.stringify(firstVariantId(model))});`);
    lines.push('  const ids = stories.map((story) => story.id);');
    lines.push('  return (');
    lines.push('    <div class="sc-export">');
    lines.push('      <select value={variant()} onChange={(event) => setVariant(event.currentTarget.value)}>');
    lines.push('        <For each={ids}>{(id) => <option value={id}>{id}</option>}</For>');
    lines.push('      </select>');
    lines.push(...shows);
    lines.push('    </div>');
    lines.push('  );');
    lines.push('}');
    lines.push('');

    return [{ path: `${model.componentName}.tsx`, content: lines.join('\n'), language: 'tsx' }];
  },
};
