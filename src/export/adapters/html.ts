import { renderMarkup } from '../markup';
import { escapeAttr, escapeHtml, headerLines, storiesLiteral } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel } from '../types';
import { firstVariantId } from './shared';

const htmlComment = (lines: readonly string[]): string =>
  ['<!--', ...lines.map((line) => `  ${line.replace(/--/g, '- -')}`), '-->'].join('\n');

export const htmlAdapter: ExportAdapter = {
  id: 'html',
  label: 'HTML + CSS',
  extension: '.html',
  language: 'html',
  dependencies: [],
  validator: { id: 'parse5', label: 'parse5' },
  files(model: ExportModel): ExportFile[] {
    const captured = model.variants.filter((v) => v.tree);
    const sections: string[] = [];
    for (const variant of captured) {
      const root = variant.tree!;
      sections.push(
        renderMarkup(root, {
          style: 'css',
          text: escapeHtml,
          attrValue: escapeAttr,
          rawAttrs: (node) =>
            node === root ? [`data-variant="${escapeAttr(variant.id)}"`, 'hidden'] : [],
        }),
      );
    }
    if (sections.length === 0) sections.push('<p data-sc-empty="true">no captured variant</p>');

    const options = model.variants
      .map((v) => `      <option value="${escapeAttr(v.id)}">${escapeHtml(v.label)}</option>`)
      .join('\n');
    const stories = storiesLiteral(model).replace(/</g, '\\u003c');

    const content = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(model.title)} — StoryCanvas export</title>
${htmlComment(headerLines(model))}
    <style>
      body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }
      [hidden] { display: none !important; }
      .sc-toolbar { margin-bottom: 12px; }
    </style>
  </head>
  <body>
    <main>
      <div class="sc-toolbar">
        <label for="sc-variant">Variant</label>
        <select id="sc-variant">
${options}
        </select>
      </div>
${sections.map((s) => indent(s, 6)).join('\n')}
    </main>
    <script type="application/json" id="sc-stories">
${stories}
    </script>
    <script>
      const select = document.getElementById('sc-variant');
      const sections = Array.from(document.querySelectorAll('[data-variant]'));
      const show = (id) => {
        for (const section of sections) section.hidden = section.dataset.variant !== id;
      };
      select.addEventListener('change', () => show(select.value));
      show(${JSON.stringify(firstVariantId(model))});
    </script>
  </body>
</html>
`;

    return [{ path: `${model.componentName}.html`, content, language: 'html' }];
  },
};

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.length ? pad + line : line))
    .join('\n');
}
