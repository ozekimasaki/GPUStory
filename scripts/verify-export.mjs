#!/usr/bin/env node
// エクスポート 10 形式を実際に生成し、形式ごとのバリデータで構文を検証する。
// 生成物とレポートはリポジトリ外（--out / SC_EXPORT_OUT / os.tmpdir()）に書く。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const eq = hit.indexOf('=');
  return eq === -1 ? process.argv[process.argv.indexOf(hit) + 1] : hit.slice(eq + 1);
}

const outDir = path.resolve(arg('out', process.env.SC_EXPORT_OUT ?? path.join(os.tmpdir(), 'storycanvas-export-verify')));
const modelPath = path.resolve(arg('model', path.join(repoRoot, 'scripts/fixtures/export-model.json')));
const only = arg('format', null);
const quiet = process.argv.includes('--quiet');

mkdirSync(outDir, { recursive: true });

// ---- バンドル（リポジトリ外へ） -------------------------------------------------
const bundleDir = path.join(outDir, 'bundle');
await esbuild.build({
  entryPoints: [path.join(repoRoot, 'src/export/index.ts')],
  outfile: path.join(bundleDir, 'index.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  logLevel: 'silent',
});
await esbuild.build({
  entryPoints: [path.join(repoRoot, 'src/export/contract-vocab.ts')],
  outfile: path.join(bundleDir, 'vocab.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  logLevel: 'silent',
});

const exporter = await import(pathToFileURL(path.join(bundleDir, 'index.mjs')).href);
const vocab = await import(pathToFileURL(path.join(bundleDir, 'vocab.mjs')).href);

const model = JSON.parse(readFileSync(modelPath, 'utf8'));

// ---- バリデータ ---------------------------------------------------------------
const RN_PRIMITIVES = new Set([
  'View', 'Text', 'Image', 'Pressable', 'TextInput', 'ScrollView', 'StyleSheet', 'FlatList', 'SectionList',
  'Switch', 'TouchableOpacity', 'SafeAreaView', 'ActivityIndicator', 'Button',
]);
const REACT_HOOKS = /\b(useState|useEffect|useMemo|useCallback|useRef|useReducer|useContext|useLayoutEffect)\b/;

async function esbuildCheck(content, filename, loader, extra = {}) {
  try {
    const result = await esbuild.transform(content, {
      loader,
      sourcefile: filename,
      jsx: 'automatic',
      logLevel: 'silent',
      ...extra,
    });
    if (result.errors?.length) return { ok: false, detail: result.errors.map((e) => e.text).join('; ') };
    return { ok: true, detail: `esbuild ${loader}: ${result.code.length}B (warnings ${result.warnings.length})` };
  } catch (error) {
    const messages = error?.errors?.map((e) => `${e.location?.line ?? '?'}:${e.location?.column ?? '?'} ${e.text}`) ?? [String(error?.message ?? error)];
    return { ok: false, detail: `esbuild ${loader}: ${messages.join('; ')}` };
  }
}

async function validateVue(file) {
  const { parse, compileScript, compileTemplate } = await import('@vue/compiler-sfc');
  const { descriptor, errors } = parse(file.content, { filename: file.path });
  if (errors.length) return { ok: false, detail: `sfc parse: ${errors.map((e) => e.message).join('; ')}` };
  let script;
  try {
    script = compileScript(descriptor, { id: 'sc-export' });
  } catch (error) {
    return { ok: false, detail: `compileScript: ${error?.message ?? error}` };
  }
  const tpl = compileTemplate({
    source: descriptor.template?.content ?? '',
    filename: file.path,
    id: 'sc-export',
    compilerOptions: { bindingMetadata: script.bindings },
  });
  if (tpl.errors.length) return { ok: false, detail: `compileTemplate: ${tpl.errors.map((e) => e.message).join('; ')}` };
  return { ok: true, detail: `sfc parse + compileScript + compileTemplate: ${tpl.code.length}B` };
}

async function validateSvelte(file) {
  const { compile } = await import('svelte/compiler');
  try {
    const out = compile(file.content, { filename: file.path, generate: 'client' });
    const warnings = out.warnings?.filter((w) => w.code !== 'a11y_no_noninteractive_element_interactions') ?? [];
    return { ok: true, detail: `svelte compile: ${out.js.code.length}B (warnings ${warnings.length})` };
  } catch (error) {
    return { ok: false, detail: `svelte compile: ${error?.message ?? error}` };
  }
}

async function validateAstro(file) {
  const mod = await import('@astrojs/compiler');
  const transform = mod.transform ?? mod.default?.transform;
  if (!transform) return { ok: false, detail: '@astrojs/compiler に transform がない' };
  try {
    const result = await transform(file.content, { filename: file.path });
    const diagnostics = result.diagnostics ?? [];
    const errors = diagnostics.filter((d) => d.severity === 1 || d.type === 'error');
    if (errors.length) return { ok: false, detail: `astro: ${errors.map((d) => d.text).join('; ')}` };
    return { ok: true, detail: `astro transform: ${result.code.length}B (diagnostics ${diagnostics.length})` };
  } catch (error) {
    return { ok: false, detail: `astro transform: ${error?.message ?? error}` };
  }
}

async function validateAngular(file) {
  const ts = await esbuildCheck(file.content, file.path, 'ts', {
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
  });
  if (!ts.ok) return ts;
  const { parseTemplate } = await import('@angular/compiler');
  const template = file.template;
  if (typeof template !== 'string') return { ok: false, detail: 'ExportFile.template が無い' };
  const parsed = parseTemplate(template, { preserveWhitespaces: true });
  if (parsed.errors?.length) {
    return { ok: false, detail: `parseTemplate: ${parsed.errors.map((e) => e.msg).join('; ')}` };
  }
  return { ok: true, detail: `${ts.detail} + parseTemplate: ${parsed.nodes.length} nodes` };
}

async function validateHtml(file) {
  const { parse } = await import('parse5');
  const errors = [];
  parse(file.content, { onParseError: (e) => errors.push(e) });
  if (errors.length) return { ok: false, detail: `parse5: ${errors.map((e) => e.code).join(', ')}` };
  return { ok: true, detail: 'parse5: 0 parse errors' };
}

async function validateReactNative(file) {
  const ts = await esbuildCheck(file.content, file.path, 'tsx');
  if (!ts.ok) return ts;
  const importLine = /^import \{([^}]*)\} from 'react-native';$/m.exec(file.content);
  if (!importLine) return { ok: false, detail: "react-native からの import が無い" };
  const imported = importLine[1].split(',').map((s) => s.trim()).filter(Boolean);
  const bad = imported.filter((n) => !RN_PRIMITIVES.has(n));
  if (bad.length) return { ok: false, detail: `RN プリミティブ以外を import: ${bad.join(', ')}` };
  const tags = new Set([...file.content.matchAll(/<([A-Za-z][A-Za-z0-9.]*)/g)].map((m) => m[1]));
  const badTags = [...tags].filter((t) => !RN_PRIMITIVES.has(t));
  if (badTags.length) return { ok: false, detail: `RN プリミティブ以外の JSX タグ: ${badTags.join(', ')}` };
  if (!/StyleSheet\.create\(/.test(file.content)) return { ok: false, detail: 'StyleSheet.create が無い' };
  return { ok: true, detail: `${ts.detail} + RN プリミティブ ${imported.length} 種 / JSX ${tags.size} 種` };
}

async function validateSolid(file) {
  const ts = await esbuildCheck(file.content, file.path, 'tsx');
  if (!ts.ok) return ts;
  if (!/from 'solid-js'/.test(file.content)) return { ok: false, detail: "solid-js の import が無い" };
  if (!/createSignal\(/.test(file.content)) return { ok: false, detail: 'createSignal を使っていない' };
  if (!/<Show\b/.test(file.content) || !/<For\b/.test(file.content)) return { ok: false, detail: 'Show / For を使っていない' };
  if (REACT_HOOKS.test(file.content) || /from 'react'/.test(file.content)) return { ok: false, detail: 'React のフックまたは react import が混入' };
  if (/className=/.test(file.content)) return { ok: false, detail: 'className が混入（Solid は class）' };
  return { ok: true, detail: `${ts.detail} + solid-js 検査 OK` };
}

async function validateReact(file) {
  const ts = await esbuildCheck(file.content, file.path, 'tsx');
  if (!ts.ok) return ts;
  if (!/export default meta;/.test(file.content)) return { ok: false, detail: 'CSF の default export が無い' };
  if (/export function /.test(file.content)) return { ok: false, detail: 'ラッパーが export されている（CSF ローダーが_variant と誤認する）' };
  if (!/const meta = \{/.test(file.content)) return { ok: false, detail: 'meta 宣言が無い' };
  const exported = [...file.content.matchAll(/^export const ([A-Za-z_$][\w$]*) = /gm)].map((m) => m[1]);
  if (exported.length === 0) return { ok: false, detail: 'バリアントの export が無い' };
  return { ok: true, detail: `${ts.detail} + CSF: default meta + ${exported.length} variants` };
}

async function validateLit(file) {
  const ts = await esbuildCheck(file.content, file.path, 'ts', {
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
  });
  if (!ts.ok) return ts;
  if (!/extends LitElement/.test(file.content)) return { ok: false, detail: 'LitElement を継承していない' };
  if (!/@property\(/.test(file.content)) return { ok: false, detail: '@property が無い' };
  if (!/customElements\.define\(/.test(file.content)) return { ok: false, detail: 'customElements.define が無い' };
  return { ok: true, detail: `${ts.detail} + Lit 検査 OK` };
}

/**
 * 実パーサ（expo/exact の contract-syntax）で構文を検証し、語彙は別途突き合わせる。
 * parse_source_all は文法定義だけで語彙（tagName/styleName/attrName）を検査しないため、
 * 両方を必ず走らせる。lowering（contract build）は検証対象外。
 */
// 生成器が要素属性として出すハンドラ。tags.rs の `AttrTarget::Handler` に press がある。
const CONTRACT_HANDLERS = new Set(['press']);

const CONTRACT_VIEW_KEYWORDS = new Set([
  'if', 'else', 'for', 'when', 'match', 'case', 'component', 'props', 'inject', 'provide', 'slot',
  'state', 'derive', 'resource', 'mutation', 'action', 'task', 'sequence', 'members', 'view', 'shape', 'test',
]);

function contractVocabCheck(files) {
  const bad = [];
  for (const file of files) {
    const isTest = file.path.endsWith('.test.contract');
    const lines = file.content.split('\n');
    let viewIndent = null;
    lines.forEach((line, i) => {
      const at = `${file.path}:${i + 1}`;
      const indent = /^ */.exec(line)[0].length;
      const trimmed = line.trim();
      if (trimmed.startsWith('//')) return;
      if (line.includes('\t')) bad.push(`${at} タブ文字`);
      if (indent % 2 !== 0) bad.push(`${at} インデントが 2 の倍数でない`);
      if (trimmed.endsWith(';')) bad.push(`${at} 末尾セミコロン`);
      if (/[<>]/.test(line)) bad.push(`${at} 山括弧`);
      if (isTest) return;

      if (viewIndent !== null && indent <= viewIndent) viewIndent = null;
      if (trimmed === 'view') {
        viewIndent = indent;
        return;
      }
      if (viewIndent === null) return;

      const el = /^([a-z][A-Za-z0-9_-]*)(?:\s|$)/.exec(trimmed);
      if (el) {
        const tag = el[1];
        const known = vocab.CONTRACT_TAGS.has(tag) || Object.values(vocab.HTML_TO_CONTRACT_TAG).includes(tag);
        if (!known && !CONTRACT_VIEW_KEYWORDS.has(tag)) bad.push(`${at} 未許可タグ ${tag}`);
      }
      for (const m of trimmed.matchAll(/(?<![=!<>])([A-Za-z_][A-Za-z0-9_-]*)=(?!=)/g)) {
        const name = m[1];
        const ok =
          vocab.CONTRACT_ATTRS.has(name) ||
          vocab.CONTRACT_STYLE_ROWS.has(name) ||
          Object.values(vocab.CONTRACT_ATTR_ALIAS).includes(name) ||
          CONTRACT_HANDLERS.has(name);
        if (!ok) bad.push(`${at} 未許可の属性/スタイル ${name}`);
      }
    });
  }
  return bad;
}

function validateContract(files) {
  const bad = contractVocabCheck(files);
  if (bad.length) return { ok: false, detail: `語彙: ${bad.slice(0, 6).join('; ')}`, mode: 'vocab' };

  const bin = process.env.CONTRACT_SYNTAX_CHECK;
  if (!bin || !existsSync(bin)) {
    return { ok: true, detail: '語彙: 構造検査 OK（実パーサ未使用。CONTRACT_SYNTAX_CHECK で有効化）', mode: 'vocab' };
  }
  for (const file of files) {
    const target = path.join(outDir, 'contract', file.path);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.content);
    try {
      execFileSync(bin, [target], { stdio: 'pipe' });
    } catch (error) {
      const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
      return { ok: false, detail: `contract-syntax: ${out || error.message}`, mode: 'vocab+parser' };
    }
  }
  return { ok: true, detail: `語彙: OK / parse_source_all: ${files.length} ファイル OK`, mode: 'vocab+parser' };
}

const VALIDATORS = {
  react: validateReact,
  vue: (f) => validateVue(f),
  svelte: (f) => validateSvelte(f),
  astro: (f) => validateAstro(f),
  html: (f) => validateHtml(f),
  contract: null,
  'react-native': (f) => validateReactNative(f),
  lit: (f) => validateLit(f),
  solid: (f) => validateSolid(f),
  angular: (f) => validateAngular(f),
};

// ---- 実行 ---------------------------------------------------------------------
const formats = exporter.listExportFormats();
const results = [];
let failed = 0;

for (const format of formats) {
  if (only && format.id !== only) continue;
  const entry = { id: format.id, label: format.label, extension: format.extension, validator: format.validator, files: [], ok: true, detail: '' };
  try {
    const files = exporter.generateExport(model, format.id);
    const dir = path.join(outDir, format.id);
    for (const file of files) {
      const target = path.join(dir, file.path);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, file.content);
      entry.files.push({ path: file.path, bytes: Buffer.byteLength(file.content) });
    }
    const all = files.map((f) => f.content).join('\n');
    const missing = [model.storyId, model.componentName, ...model.variants.map((v) => v.id)].filter((s) => !all.includes(s));
    if (missing.length) {
      entry.ok = false;
      entry.detail = `情報欠落: ${missing.join(', ')}`;
    } else if (all.includes('[object Object]')) {
      entry.ok = false;
      entry.detail = '[object Object] が混入';
    } else if (format.id === 'contract') {
      const r = validateContract(files);
      entry.ok = r.ok;
      entry.detail = r.detail;
      entry.mode = r.mode;
    } else {
      const primary = files[0];
      const r = await VALIDATORS[format.id](primary);
      entry.ok = r.ok;
      entry.detail = r.detail;
    }
  } catch (error) {
    entry.ok = false;
    entry.detail = `生成失敗: ${error?.stack ?? error}`;
  }
  if (!entry.ok) failed += 1;
  results.push(entry);
  if (!quiet) {
    const mark = entry.ok ? 'ok  ' : 'FAIL';
    console.log(`${mark} ${entry.id.padEnd(13)} ${entry.extension.padEnd(15)} ${entry.files.map((f) => f.path).join(', ')}`);
    console.log(`     ${entry.detail}`);
  }
}

const report = { model: modelPath, outDir, generatedAt: new Date().toISOString(), results, failed };
writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
writeFileSync(
  path.join(outDir, 'report.md'),
  [
    `# export verify (${new Date().toISOString()})`,
    '',
    `- model: \`${modelPath}\``,
    `- out: \`${outDir}\``,
    '',
    '| format | ext | result | validator | detail |',
    '| --- | --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.label} | \`${r.extension}\` | ${r.ok ? 'ok' : 'FAIL'} | ${r.validator} | ${r.detail.replace(/\|/g, '\\|')} |`),
    '',
  ].join('\n'),
);

console.log(`\n${results.length - failed}/${results.length} formats ok — ${path.join(outDir, 'report.md')}`);
process.exit(failed ? 1 : 0);
