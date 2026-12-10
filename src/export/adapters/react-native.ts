import { escapeAttr, escapeJsxText, indentLines, storiesLiteral, commentBlock } from '../serialize';
import type { ExportAdapter, ExportFile, ExportModel, ExportNode } from '../types';
import { firstVariantId } from './shared';

const TEXT_TAGS = new Set([
  'p', 'span', 'strong', 'b', 'em', 'i', 'small', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'dt', 'dd',
  'label', 'code', 'pre', 'time', 'caption', 'blockquote', 'figcaption', 'legend', 'q', 'cite', 'abbr', 'mark',
]);
const PRESSABLE_TAGS = new Set(['button', 'a', 'summary']);
const INPUT_TAGS = new Set(['input', 'textarea']);
const SKIP_TAGS = new Set(['br', 'wbr', 'source', 'track', 'area', 'col', 'colgroup', 'embed', 'param', 'meta', 'link', 'base']);

const RN_STYLE: Record<string, string> = {
  display: 'display',
  position: 'position',
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  width: 'width',
  height: 'height',
  'min-width': 'minWidth',
  'max-width': 'maxWidth',
  'min-height': 'minHeight',
  'max-height': 'maxHeight',
  'margin-top': 'marginTop',
  'margin-right': 'marginRight',
  'margin-bottom': 'marginBottom',
  'margin-left': 'marginLeft',
  'padding-top': 'paddingTop',
  'padding-right': 'paddingRight',
  'padding-bottom': 'paddingBottom',
  'padding-left': 'paddingLeft',
  'flex-direction': 'flexDirection',
  'flex-wrap': 'flexWrap',
  'flex-grow': 'flexGrow',
  'flex-shrink': 'flexShrink',
  'flex-basis': 'flexBasis',
  'justify-content': 'justifyContent',
  'align-items': 'alignItems',
  'align-self': 'alignSelf',
  'align-content': 'alignContent',
  gap: 'gap',
  'row-gap': 'rowGap',
  'column-gap': 'columnGap',
  'background-color': 'backgroundColor',
  color: 'color',
  opacity: 'opacity',
  'border-top-width': 'borderTopWidth',
  'border-right-width': 'borderRightWidth',
  'border-bottom-width': 'borderBottomWidth',
  'border-left-width': 'borderLeftWidth',
  'border-top-color': 'borderTopColor',
  'border-right-color': 'borderRightColor',
  'border-bottom-color': 'borderBottomColor',
  'border-left-color': 'borderLeftColor',
  'border-top-left-radius': 'borderTopLeftRadius',
  'border-top-right-radius': 'borderTopRightRadius',
  'border-bottom-right-radius': 'borderBottomRightRadius',
  'border-bottom-left-radius': 'borderBottomLeftRadius',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-style': 'fontStyle',
  'line-height': 'lineHeight',
  'letter-spacing': 'letterSpacing',
  'text-align': 'textAlign',
  'text-decoration-line': 'textDecorationLine',
  'text-transform': 'textTransform',
  'vertical-align': 'textAlignVertical',
  'aspect-ratio': 'aspectRatio',
  'z-index': 'zIndex',
};

const ROLE_MAP: Record<string, string> = {
  button: 'button',
  link: 'link',
  heading: 'header',
  list: 'list',
  listitem: 'listitem',
  text: 'text',
  image: 'image',
  img: 'image',
  none: 'none',
  search: 'search',
  checkbox: 'checkbox',
  radio: 'radio',
  switch: 'switch',
  tab: 'tab',
  tablist: 'tablist',
  timer: 'timer',
  alert: 'alert',
  summary: 'summary',
};

const GENERIC_FAMILIES = /^(system-ui|-apple-system|BlinkMacSystemFont|ui-(sans|serif|monospace)-?[a-z]*|sans-serif|serif|monospace|cursive|fantasy|inherit)$/i;

/** CSS の初期値。RN で落としても情報を失わないので注記しない。 */
const SILENT_DEFAULTS: Record<string, string> = {
  'font-style': 'normal',
  'font-weight': '400',
  'letter-spacing': 'normal',
  'text-transform': 'none',
  'min-width': 'auto',
  'min-height': 'auto',
};

interface Ctx {
  styles: Map<string, Record<string, string | number>>;
  used: Set<string>;
  notes: Set<string>;
  counter: number;
}

function rnValue(prop: string, value: string): string | number | undefined {
  if (prop === 'font-weight') return value;
  const px = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  if (px) return Number(px[1]);
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (/^-?\d+(?:\.\d+)?%$/.test(value)) return value;
  if (prop === 'display') return value === 'none' ? 'none' : 'flex';
  if (prop === 'position') return value === 'absolute' || value === 'relative' ? value : 'absolute';
  if (value === 'auto') return prop.startsWith('margin') || prop === 'flex-basis' ? 'auto' : undefined;
  if (value === 'normal' || value === 'none' || value === 'initial' || value === 'unset') return undefined;
  return value;
}

function collectStyle(node: ExportNode, ctx: Ctx, isImage: boolean): string | null {
  const out: Record<string, string | number> = {};
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  const borderStyles = sides.map((s) => node.styles[`border-${s}-style`]);
  if (borderStyles.every((v) => v !== undefined && v === borderStyles[0])) {
    const mapped = rnValue('border-style', borderStyles[0]!);
    if (mapped !== undefined) out.borderStyle = mapped;
  }
  const overflows = [node.styles['overflow-x'], node.styles['overflow-y']];
  if (overflows.every((v) => v !== undefined && v === overflows[0])) out.overflow = overflows[0]!;
  if (isImage && node.styles['object-fit']) {
    const fit = node.styles['object-fit'];
    out.resizeMode = fit === 'contain' ? 'contain' : fit === 'fill' ? 'stretch' : 'cover';
  }
  for (const [prop, value] of Object.entries(node.styles)) {
    if (prop.startsWith('border-') && prop.endsWith('-style')) continue;
    if (prop === 'overflow-x' || prop === 'overflow-y' || prop === 'object-fit') continue;
    const mapped = RN_STYLE[prop];
    if (!mapped) {
      ctx.notes.add(`RN 非対応のプロパティを落とした: ${prop}`);
      continue;
    }
    if (SILENT_DEFAULTS[prop] === value) continue;
    if (mapped === 'fontFamily') {
      const first = value.split(',')[0]!.trim().replace(/^["']|["']$/g, '');
      if (GENERIC_FAMILIES.test(first)) {
        ctx.notes.add(`font-family は RN のシステム既定にした（CSS スタック不可）: ${first}`);
        continue;
      }
      out.fontFamily = first;
      continue;
    }
    const v = rnValue(prop, value);
    if (v === undefined) {
      ctx.notes.add(`RN で表現できない値を落とした: ${prop}=${value}`);
      continue;
    }
    out[mapped] = v;
  }
  if (Object.keys(out).length === 0) return null;
  const key = `s${ctx.counter++}`;
  ctx.styles.set(key, out);
  return key;
}

function hasElementChild(node: ExportNode): boolean {
  return node.children.some((c) => c.tag !== '#text');
}

function renderNode(node: ExportNode, depth: number, ctx: Ctx): string[] {
  const pad = '  '.repeat(depth);
  if (node.tag === '#text') {
    return [`${pad}<Text>${escapeJsxText(node.text ?? '')}</Text>`];
  }
  if (SKIP_TAGS.has(node.tag)) return [];
  if (node.svg) {
    ctx.notes.add('SVG サブツリーは RN に写せないため View に置換した');
    return [`${pad}<View testID="${escapeAttr(node.attrs['data-testid'] ?? '')}" />`];
  }

  let component = 'View';
  let isImage = false;
  if (node.tag === 'img') {
    if (node.attrs.src) {
      component = 'Image';
      isImage = true;
    } else {
      ctx.notes.add('src のない img は View に置換した');
    }
  } else if (INPUT_TAGS.has(node.tag)) component = 'TextInput';
  else if (PRESSABLE_TAGS.has(node.tag)) component = 'Pressable';
  else if (TEXT_TAGS.has(node.tag) && !hasElementChild(node)) component = 'Text';
  else if (node.tag === 'select') {
    component = 'Pressable';
    ctx.notes.add('select は RN に対応物がないため Pressable に置換した');
  }

  const props: string[] = [];
  const testId = node.attrs['data-testid'];
  if (testId) props.push(`testID="${escapeAttr(testId)}"`);
  const label = node.attrs['aria-label'] ?? (isImage ? node.attrs.alt : undefined);
  if (label) props.push(`accessibilityLabel="${escapeAttr(label)}"`);
  const role = node.attrs.role ? ROLE_MAP[node.attrs.role] : undefined;
  if (role) props.push(`accessibilityRole="${escapeAttr(role)}"`);
  if (isImage) props.push(`source={{ uri: ${JSON.stringify(node.attrs.src)} }}`);
  if (node.attrs.placeholder) props.push(`placeholder="${escapeAttr(node.attrs.placeholder)}"`);
  if (node.attrs.value !== undefined && component === 'TextInput') props.push(`value="${escapeAttr(node.attrs.value)}"`);
  if (node.attrs.disabled !== undefined && node.attrs.disabled !== 'false') {
    if (component === 'TextInput') props.push('editable={false}');
    else if (component === 'Pressable') props.push('disabled');
  }
  for (const name of Object.keys(node.attrs)) {
    if (['data-testid', 'aria-label', 'role', 'alt', 'src', 'placeholder', 'value', 'disabled', 'type', 'name', 'id'].includes(name)) continue;
    ctx.notes.add(`RN に対応しない属性を落とした: ${name}`);
  }

  const styleKey = collectStyle(node, ctx, isImage);
  if (styleKey) props.push(`style={styles.${styleKey}}`);

  ctx.used.add(component);
  const open = `${pad}<${component}${props.length ? ` ${props.join(' ')}` : ''}`;
  const children = node.children.flatMap((child) => renderNode(child, depth + 1, ctx));
  if (children.length === 0) return [`${open} />`];
  if (children.length === 1 && node.children[0]?.tag === '#text') {
    return [`${open}>${escapeJsxText(node.children[0].text ?? '')}</${component}>`];
  }
  return [`${open}>`, ...children, `${pad}</${component}>`];
}

export const reactNativeAdapter: ExportAdapter = {
  id: 'react-native',
  label: 'React Native',
  extension: '.tsx',
  language: 'tsx',
  dependencies: [{ name: 'react-native', note: 'Expo でもそのまま使える（expo 固有 API は使わない）' }],
  validator: { id: 'rn', label: 'esbuild (tsx) + RN プリミティブ検査' },
  files(model: ExportModel): ExportFile[] {
    const ctx: Ctx = { styles: new Map(), used: new Set(['View', 'StyleSheet']), notes: new Set(), counter: 0 };
    const captured = model.variants.filter((v) => v.tree);
    const blocks: string[] = [];
    for (const variant of captured) {
      blocks.push(indentLines(renderNode(variant.tree!, 0, ctx).join('\n'), 4));
    }
    if (blocks.length === 0) ctx.used.add('Text');

    const lines: string[] = [];
    lines.push(commentBlock(model));
    for (const note of [...ctx.notes].sort()) lines.push(`// note: ${note}`);
    lines.push('');
    lines.push(`import { ${[...ctx.used].sort().join(', ')} } from 'react-native';`);
    lines.push('');
    lines.push(`export const stories = ${storiesLiteral(model)};`);
    lines.push('');
    lines.push(
      `export function ${model.componentName}({ variant = ${JSON.stringify(firstVariantId(model))} }: { variant?: string }) {`,
      '  return (',
      '    <View style={styles.root}>',
    );
    if (blocks.length === 0) {
      lines.push('      <Text>no captured variant</Text>');
    } else {
      captured.forEach((variant, index) => {
        lines.push(
          index === 0
            ? `      {variant === ${JSON.stringify(variant.id)} ? (`
            : `      ) : variant === ${JSON.stringify(variant.id)} ? (`,
        );
        lines.push(blocks[index]);
      });
      lines.push('      ) : null}');
    }
    lines.push('    </View>', '  );', '}', '');
    lines.push('const styles = StyleSheet.create({');
    lines.push("  root: { flexDirection: 'column' },");    for (const [key, value] of ctx.styles) {
      const entries = Object.entries(value)
        .map(([k, v]) => `${k}: ${typeof v === 'number' ? v : JSON.stringify(v)}`)
        .join(', ');
      lines.push(`  ${key}: { ${entries} },`);
    }
    lines.push('});');
    lines.push('');

    return [{ path: `${model.componentName}.tsx`, content: lines.join('\n'), language: 'tsx' }];
  },
};
