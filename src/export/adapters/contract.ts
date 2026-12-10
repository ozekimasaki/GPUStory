import {
  CONTRACT_ATTR_ALIAS,
  CONTRACT_ATTRS,
  CONTRACT_BOOL_ATTRS,
  CONTRACT_NUMERIC_ATTRS,
  CONTRACT_SKIP_TAGS,
  CONTRACT_STYLE_ROWS,
  CONTRACT_TAGS,
  HTML_TO_CONTRACT_TAG,
  isContractName,
} from '../contract-vocab';
import { contractIdent, kebabCase, pascalCase, uniqueName } from '../naming';
import { commentBlock, contractString, contractStyleValue, jsonType } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel, ExportNode, ExportVariant, JsonValue } from '../types';
import { storySlug, variantTestId } from './shared';

interface Ctx {
  used: Set<string>;
  decls: string[];
  notes: string[];
  textIds: Map<ExportNode, string>;
  stateName: string;
  actionName: string;
  paramName: string;
}

const PRIMITIVE: Record<string, string> = {
  string: 'string',
  number: 'number',
  boolean: 'bool',
  null: 'option<string>',
  unknown: 'string',
};

function attrParts(node: ExportNode, withStyles: boolean): string[] {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const raw of Object.keys(node.attrs).sort()) {
    const name = CONTRACT_ATTR_ALIAS[raw] ?? raw;
    const value = node.attrs[raw];
    if (!CONTRACT_ATTRS.has(name) || !isContractName(name) || seen.has(name)) continue;
    seen.add(name);
    if (CONTRACT_BOOL_ATTRS.has(name)) {
      if (value !== 'false') parts.push(`${name}=true`);
    } else if (CONTRACT_NUMERIC_ATTRS.has(name) && /^-?\d+(?:\.\d+)?$/.test(value)) {
      parts.push(`${name}=${value}`);
    } else {
      parts.push(`${name}=${contractString(value)}`);
    }
  }
  if (!withStyles) return parts;
  for (const prop of Object.keys(node.styles).sort()) {
    if (!CONTRACT_STYLE_ROWS.has(prop) || seen.has(prop)) continue;
    seen.add(prop);
    parts.push(`${prop}=${contractStyleValue(node.styles[prop])}`);
  }
  return parts;
}

function contractTag(node: ExportNode): string | null {
  if (CONTRACT_SKIP_TAGS.has(node.tag)) return null;
  const mapped = HTML_TO_CONTRACT_TAG[node.tag];
  if (mapped) return mapped;
  return CONTRACT_TAGS.has(node.tag) ? node.tag : 'box';
}

function renderNode(node: ExportNode, depth: number, ctx: Ctx): string[] {
  const pad = '  '.repeat(depth);
  if (node.tag === '#text') {
    const testId = ctx.textIds.get(node);
    return [`${pad}text ${contractString(node.text ?? '')}${testId ? ` testId=${contractString(testId)}` : ''}`];
  }
  if (node.svg) {
    const parts = attrParts(node, false);
    return [
      `${pad}// svg subtree omitted (${node.tag})`,
      `${pad}box${parts.length ? ` ${parts.join(' ')}` : ''}`,
    ];
  }
  const tag = contractTag(node);
  if (!tag) return [];
  const parts = attrParts(node, true);
  const head = `${pad}${tag}${parts.length ? ` ${parts.join(' ')}` : ''}`;
  const children = node.children.flatMap((child) => renderNode(child, depth + 1, ctx));
  return children.length === 0 ? [head] : [head, ...children];
}

function firstTextNode(node: ExportNode): ExportNode | null {
  if (node.tag === '#text') return (node.text ?? '').trim() ? node : null;
  for (const child of node.children) {
    const found = firstTextNode(child);
    if (found) return found;
  }
  return null;
}

function typeOfValues(values: readonly JsonValue[], hint: string, ctx: Ctx): string {
  const types = [...new Set(values.map(jsonType))];
  if (types.length === 0) return 'string';
  if (types.length > 1) {
    ctx.notes.push(`${hint}: 型が混在（${types.join('/')}）のため string とした`);
    return 'string';
  }
  const type = types[0];
  if (type === 'object') return shapeFor(values, hint, ctx);
  if (type === 'array') {
    const items = values.flatMap((v) => (Array.isArray(v) ? v : []));
    return `${typeOfValues(items, `${hint}Item`, ctx)}[]`;
  }
  return PRIMITIVE[type] ?? 'string';
}

function shapeFor(values: readonly JsonValue[], hint: string, ctx: Ctx): string {
  const name = uniqueName(contractIdent(`${hint}Arg`, 'Shape'), ctx.used);
  const fields = new Map<string, JsonValue[]>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const [key, v] of Object.entries(value)) {
      if (!fields.has(key)) fields.set(key, []);
      fields.get(key)!.push(v);
    }
  }
  const lines = [`shape ${name}`];
  for (const [key, vals] of fields) {
    const fieldName = contractIdent(key, 'field');
    lines.push(`  ${fieldName}: ${typeOfValues(vals, `${hint}${pascalCase(key)}`, ctx)}`);
  }
  ctx.decls.push(lines.join('\n'));
  return name;
}

function propSection(model: ExportModel, ctx: Ctx): string[] {
  const lines: string[] = [];
  for (const prop of model.props) {
    const name = uniqueName(contractIdent(prop.name, 'arg'), ctx.used);
    if (name !== prop.name) ctx.notes.push(`prop ${prop.name} は Contract の名前規則に合わせて ${name} に改名した`);
    const values = model.variants
      .map((v) => v.args[prop.name])
      .filter((v): v is JsonValue => v !== undefined);
    lines.push(`    ${name}: ${typeOfValues(values, pascalCase(prop.name) || 'Arg', ctx)}`);
  }
  return lines.length ? ['  props', ...lines] : [];
}

function variantBranches(variants: readonly ExportVariant[], index: number, depth: number, ctx: Ctx): string[] {
  const variant = variants[index];
  const pad = '  '.repeat(depth);
  const lines = [
    `${pad}// variant ${variant.id} (${variant.label}) args: ${JSON.stringify(variant.args)}`,
    `${pad}if ${ctx.stateName} == ${contractString(variant.id)}`,
    ...renderNode(variant.tree!, depth + 1, ctx),
  ];
  if (index + 1 < variants.length) {
    lines.push(`${pad}else`, ...variantBranches(variants, index + 1, depth + 1, ctx));
  }
  return lines;
}

export const contractAdapter: ExportAdapter = {
  id: 'contract',
  label: 'Exact (Contract)',
  extension: '.contract',
  language: 'contract',
  dependencies: [
    {
      name: 'expo/exact',
      note: 'Contract は pre-1.0 でパッケージ配布なし。検証は expo/exact の contract/syntax パーサで行う',
    },
  ],
  validator: { id: 'contract-syntax', label: 'contract-syntax parse_source_all' },
  files(model: ExportModel): ExportFile[] {
    const slug = storySlug(model);
    const captured = model.variants.filter((v) => v.tree);
    const ctx: Ctx = {
      used: new Set<string>([model.componentName]),
      decls: [],
      notes: [],
      textIds: new Map(),
      stateName: 'scVariant',
      actionName: 'scPick',
      paramName: 'nextId',
    };
    ctx.stateName = uniqueName('scVariant', ctx.used);
    ctx.actionName = uniqueName('scPick', ctx.used);
    ctx.paramName = uniqueName('nextId', ctx.used);

    const texts = new Map<string, { testId: string; text: string }>();
    for (const variant of captured) {
      const node = firstTextNode(variant.tree!);
      if (!node) continue;
      const testId = `${variantTestId(model, variant)}-text`;
      ctx.textIds.set(node, testId);
      texts.set(variant.id, { testId, text: node.text ?? '' });
    }

    const props = propSection(model, ctx);
    const firstId = captured[0]?.id ?? 'default';

    const body: string[] = [];
    body.push(`  state ${ctx.stateName} = ${contractString(firstId)}`);
    body.push(`  action ${ctx.actionName}(${ctx.paramName}: string)`);
    body.push(`    ${ctx.stateName} = ${ctx.paramName}`);
    body.push('  view');
    body.push(`    column testId=${contractString(`${slug}-root`)} gap=8`);
    if (captured.length > 0) {
      body.push('      row gap=8 flex-wrap="wrap"');
      for (const variant of captured) {
        body.push(
          `        button press=${ctx.actionName}(${contractString(variant.id)}) testId=${contractString(`${slug}-pick-${kebabCase(variant.id) || 'variant'}`)}`,
          `          text ${contractString(variant.label)}`,
        );
      }
      body.push(...variantBranches(captured, 0, 3, ctx));
    } else {
      body.push('      // キャプチャされたバリアントがない');
      body.push('      box');
    }

    const header = [...commentBlock(model).split('\n'), ...ctx.notes.map((n) => `// note: ${n}`)].join('\n');
    const component = [`component ${model.componentName}`, ...props, ...body].join('\n');
    const main = [header, '', ...ctx.decls, '', component, ''].join('\n');

    const steps: string[] = ['  size 1200x800'];
    if (captured.length > 0) {
      const first = captured[0];
      steps.push(`  expect tree has ${contractString(variantTestId(model, first))}`);
      const firstText = texts.get(first.id);
      if (firstText) steps.push(`  expect text ${contractString(firstText.testId)} == ${contractString(firstText.text)}`);
      for (const variant of captured.slice(1)) {
        steps.push(`  tap ${contractString(`${slug}-pick-${kebabCase(variant.id) || 'variant'}`)}`);
        steps.push(`  expect tree has ${contractString(variantTestId(model, variant))}`);
      }
    } else {
      steps.push(`  expect tree has ${contractString(`${slug}-root`)}`);
    }

    const test = [
      `// Generated by StoryCanvas export — ${model.storyId}`,
      `// ${model.title} / ${model.componentName}`,
      `// 前提: component ${model.componentName} をルートとして描画している（variant は先頭が既定）`,
      '',
      `test ${contractString(`${model.title}: 先頭バリアントが描画され、切り替えで各バリアントが出る`)}`,
      ...steps,
      '',
    ].join('\n');

    return [
      { path: `${slug}.contract`, content: main, language: 'contract' },
      { path: `${slug}.test.contract`, content: test, language: 'contract' },
    ];
  },
};
