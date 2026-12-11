import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  Copy,
  Eye,
  Grid3x3,
  Info,
  Layers,
  Maximize2,
  Moon,
  MousePointerClick,
  Palette,
  Pause,
  Play,
  Ruler,
  Search,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PreviewAnnotations } from '../stories/previewAnnotations';
import type { RuntimeSnapshot } from '../stories/runtime';
import { runtime } from '../stories/runtime';
import type { StoryIndexEntry } from '../stories/storyIndex';
import type { ExpandedStory, StoryMeta, Theme } from '../stories/types';
import { expandVariant } from '../matrix/expand';
import { StoryFrame } from '../shell/StoryFrame';
import { ControlsPanel } from '../shell/ControlsPanel';
import { StoryRuntimeProvider } from '../stories/runtimeContext';
import { StoryLifecycleCell } from '../stories/StoryLifecycleCell';
import { hasLifecycle } from '../stories/lifecycle';
import { docgenFor } from './docgen';
import { resolveDocsOf, type DocsEntry } from './registry';
import { extractExportSource } from './source';
import { rawStorySource } from './storySource';

export interface DocsContextValue {
  entry: DocsEntry;
  storyEntries: readonly StoryIndexEntry[];
  stories: readonly StoryMeta[];
  preview: PreviewAnnotations;
  runtimeSnap: RuntimeSnapshot;
  /** autodocs / `Meta of` の対象。 */
  target: StoryMeta | null;
}

const DocsContext = createContext<DocsContextValue | null>(null);

export function DocsProvider({ value, children }: { value: DocsContextValue; children: ReactNode }) {
  return <DocsContext.Provider value={value}>{children}</DocsContext.Provider>;
}

function useDocs(): DocsContextValue {
  const value = useContext(DocsContext);
  if (!value) throw new Error('Docs blocks must be rendered inside DocsProvider');
  return value;
}

interface BlockProps {
  of?: string;
  title?: string;
  children?: ReactNode;
  [key: string]: unknown;
}

function resolveTarget(of: string | undefined, ctx: DocsContextValue): { meta: StoryMeta | null; entry: StoryIndexEntry | null } {
  if (!of) return { meta: ctx.target, entry: null };
  const entry = resolveDocsOf(of, ctx.storyEntries);
  if (!entry) return { meta: null, entry: null };
  return { meta: ctx.stories.find((story) => story.id === entry.storyId) ?? null, entry };
}

export function Meta({ of, title, description }: BlockProps) {
  const ctx = useDocs();
  const { meta } = resolveTarget(of, ctx);
  const heading = title ?? meta?.title ?? ctx.entry.title;
  const summary =
    description ??
    (typeof meta?.parameters === 'object'
      ? (meta?.parameters as { docs?: { description?: { component?: unknown } } } | undefined)?.docs?.description
          ?.component
      : undefined);
  return (
    <header data-testid="docs-meta" className="mb-6 border-b pb-4" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
      <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
      {typeof summary === 'string' && summary.trim() && (
        <p className="mt-1 text-sm text-[light-dark(#52525b,#a1a1aa)]">{summary}</p>
      )}
    </header>
  );
}

export function Title({ children, title }: BlockProps) {
  return <h1 className="mb-2 text-xl font-semibold tracking-tight">{children ?? title}</h1>;
}

export function Subtitle({ children }: BlockProps) {
  return <p className="mb-6 text-sm text-[light-dark(#52525b,#a1a1aa)]">{children}</p>;
}

export function Description({ of, children }: BlockProps) {
  const ctx = useDocs();
  const { meta } = resolveTarget(of, ctx);
  const text = typeof children === 'string' ? children : (meta?.description ?? docgenFor(meta ?? ctx.target ?? ctx.stories[0])?.description);
  if (!text) return null;
  return (
    <p data-testid="docs-description" className="mb-6 text-sm leading-6 text-[light-dark(#3f3f46,#d4d4d8)]">
      {text}
    </p>
  );
}

function StoryCanvas({
  meta,
  variantId,
  theme,
  width,
  height,
}: {
  meta: StoryMeta;
  variantId?: string;
  theme?: Theme;
  width?: number;
  height?: number;
}) {
  const ctx = useDocs();
  const variant = meta.variants.find((v) => v.id === variantId) ?? meta.variants[0];
  const axisTheme: Theme = theme ?? 'light';
  const axisWidth = width ?? meta.widths?.[0] ?? 480;
  const locale = meta.locales?.[0] ?? 'ja';
  const inst: ExpandedStory = useMemo(
    () =>
      expandVariant(meta, variant, axisTheme, axisWidth, locale, {
        includeAnimated: true,
        preview: ctx.preview,
        runtime: ctx.runtimeSnap,
      }),
    [meta, variant, axisTheme, axisWidth, locale, ctx.preview, ctx.runtimeSnap],
  );
  const heightPx = height ?? Math.max(140, inst.bodyHeight);
  return (
    <div data-testid="docs-canvas" data-story-key={inst.storyKey} className="my-4">
      <StoryFrame
        theme={axisTheme}
        width={axisWidth}
        height={heightPx}
        label={inst.label}
        backdrop={meta.backdrop}
        globals={inst.globals}
        zoom={1}
        storyId={inst.storyId}
        variantId={inst.variantId}
        storyKey={inst.storyKey}
      >
        {hasLifecycle(inst) ? (
          <StoryLifecycleCell inst={inst} context={inst.context} />
        ) : (
          <StoryRuntimeProvider
            value={{
              storyKey: inst.storyKey,
              args: inst.args,
              globals: inst.globals,
              parameters: inst.parameters,
              context: inst.context,
            }}
          >
            {inst.render(inst.context)}
          </StoryRuntimeProvider>
        )}
      </StoryFrame>
    </div>
  );
}

export function Canvas({ of, variant, theme, width, height }: BlockProps & { variant?: string; theme?: Theme; width?: number; height?: number }) {
  const ctx = useDocs();
  const { meta, entry } = resolveTarget(of, ctx);
  if (!meta) {
    return <p className="my-4 text-xs text-[light-dark(#a1a1aa,#71717a)]">Canvas: 対象 story が見つかりません（{of ?? 'of 未指定'}）</p>;
  }
  return (
    <StoryCanvas
      meta={meta}
      variantId={variant ?? entry?.variantId}
      theme={theme}
      width={width}
      height={height}
    />
  );
}

export function Story(props: BlockProps) {
  return <Canvas {...props} />;
}

export function Primary({ of, theme }: BlockProps & { theme?: Theme }) {
  const ctx = useDocs();
  const { meta, entry } = resolveTarget(of, ctx);
  if (!meta) return null;
  return <StoryCanvas meta={meta} variantId={entry?.variantId ?? meta.variants[0].id} theme={theme} />;
}

export function Stories({ of, exclude }: BlockProps & { exclude?: string[] }) {
  const ctx = useDocs();
  const { meta } = resolveTarget(of, ctx);
  if (!meta) return null;
  const skip = new Set(exclude ?? []);
  const variants = meta.variants.filter((variant) => !variant.animated && !skip.has(variant.id));
  return (
    <div data-testid="docs-stories">
      {variants.map((variant) => (
        <section key={variant.id} className="mt-8">
          <h3 className="mb-1 text-base font-semibold">{variant.label}</h3>
          <p className="mb-2 font-mono text-[11px] text-[light-dark(#71717a,#a1a1aa)]">{variant.id}</p>
          <StoryCanvas meta={meta} variantId={variant.id} />
        </section>
      ))}
    </div>
  );
}

export function Source({ of, code, language = 'tsx' }: BlockProps & { code?: string; language?: string }) {
  const ctx = useDocs();
  let snippet = typeof code === 'string' ? code : null;
  let label = '';
  if (!snippet && of) {
    const entry = resolveDocsOf(of, ctx.storyEntries);
    if (entry) {
      label = entry.id;
      const raw = rawStorySource(entry.importPath);
      snippet = raw ? extractExportSource(raw, entry.variantId) : null;
    }
  }
  if (!snippet) {
    return <p className="my-4 text-xs text-[light-dark(#a1a1aa,#71717a)]">Source: コードを解決できません（{of ?? 'of / code 未指定'}）</p>;
  }
  return (
    <div data-testid="docs-source" data-source-of={label} className="my-4 overflow-hidden rounded-md border" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
      <pre className="max-h-96 overflow-auto bg-[light-dark(#fafafa,#18181b)] p-3 text-[11px] leading-5">
        <code data-language={language}>{snippet}</code>
      </pre>
    </div>
  );
}

export function Controls({ of }: BlockProps) {
  const ctx = useDocs();
  const { meta } = resolveTarget(of, ctx);
  if (!meta) return null;
  const variant = meta.variants[0];
  const inst = useMemo(
    () =>
      expandVariant(meta, variant, 'light', meta.widths?.[0] ?? 480, meta.locales?.[0] ?? 'ja', {
        includeAnimated: true,
        preview: ctx.preview,
        runtime: ctx.runtimeSnap,
      }),
    [meta, variant, ctx.preview, ctx.runtimeSnap],
  );
  const overridden = useMemo(
    () => new Set(Object.keys(ctx.runtimeSnap.args[inst.storyKey] ?? {})),
    [ctx.runtimeSnap, inst.storyKey],
  );
  const args = inst.args;
  const argTypes = inst.argTypes;
  const docgen = docgenFor(meta);
  const names = [...new Set([...Object.keys(argTypes ?? {}), ...(docgen?.props.map((prop) => prop.name) ?? [])])].sort();
  const setArg = (key: string, value: unknown) => runtime.setArgs(meta.id, variant.id, { [key]: value });
  const resetKey = (key: string) => runtime.resetArgs(meta.id, variant.id, [key]);
  const resetAll = () => runtime.resetArgs(meta.id, variant.id);
  return (
    <section data-testid="docs-controls" className="my-6">
      <h2 className="mb-2 text-base font-semibold">Controls</h2>
      {docgen && docgen.props.length > 0 && (
        <table data-testid="docs-props" className="mb-4 w-full border-collapse text-left text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-[light-dark(#71717a,#a1a1aa)]">
              <th className="border-b py-1 pr-3 font-medium">Name</th>
              <th className="border-b py-1 pr-3 font-medium">Type</th>
              <th className="border-b py-1 pr-3 font-medium">Default</th>
              <th className="border-b py-1 font-medium">Description</th>
            </tr>
          </thead>
          <tbody>
            {docgen.props.map((prop) => (
              <tr key={prop.name} data-testid="docs-prop" data-prop={prop.name}>
                <td className="border-b py-1 pr-3 font-mono">
                  {prop.name}
                  {prop.required ? ' *' : ''}
                </td>
                <td className="border-b py-1 pr-3 font-mono text-[light-dark(#52525b,#a1a1aa)]">{prop.type ?? '-'}</td>
                <td className="border-b py-1 pr-3 font-mono text-[light-dark(#52525b,#a1a1aa)]">{prop.defaultValue ?? '-'}</td>
                <td className="border-b py-1">{prop.description || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {names.length > 0 ? (
        <ControlsPanel
          storyKey={inst.storyKey}
          args={args}
          argTypes={argTypes}
          globals={inst.globals}
          overridden={overridden}
          onSet={setArg}
          onResetKey={resetKey}
          onResetAll={resetAll}
        />
      ) : (
        <p className="text-xs text-[light-dark(#a1a1aa,#71717a)]">この story に generator 由来の control はありません。</p>
      )}
    </section>
  );
}

export interface ColorToken {
  name: string;
  value: string;
}

const DEFAULT_COLORS: ColorToken[] = [
  { name: 'background', value: '#ffffff' },
  { name: 'foreground', value: '#18181b' },
  { name: 'muted', value: '#f4f4f5' },
  { name: 'muted-foreground', value: '#71717a' },
  { name: 'primary', value: '#2563eb' },
  { name: 'accent', value: '#14b8a6' },
  { name: 'border', value: '#e4e4e7' },
  { name: 'danger', value: '#dc2626' },
];

export function ColorPalette({ colors, title = 'Colors' }: BlockProps & { colors?: ColorToken[] }) {
  const list = Array.isArray(colors) && colors.length > 0 ? colors : DEFAULT_COLORS;
  return (
    <section data-testid="docs-color-palette" className="my-6">
      <h2 className="mb-2 text-base font-semibold">{String(title)}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {list.map((color) => (
          <div key={color.name} className="rounded-md border p-2" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
            <div className="mb-1 h-10 rounded" style={{ background: color.value }} />
            <div className="truncate text-[11px] font-medium">{color.name}</div>
            <div className="font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{color.value}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const ICONS = {
  MousePointerClick,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Clock3,
  Play,
  Pause,
  Copy,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  Layers,
  Palette,
  Ruler,
  Maximize2,
  Sun,
  Moon,
  ZoomIn,
  ZoomOut,
  Grid3x3,
  Trash2,
  Info,
  AlertTriangle,
} as const;

export function IconGallery({ icons, title = 'Icons' }: BlockProps & { icons?: string[] }) {
  const names = Array.isArray(icons) && icons.length > 0 ? icons : ['MousePointerClick', 'Search', 'Layers', 'Palette', 'Ruler'];
  return (
    <section data-testid="docs-icon-gallery" className="my-6">
      <h2 className="mb-2 text-base font-semibold">{String(title)}</h2>
      <div className="flex flex-wrap gap-3">
        {names.map((name) => {
          const Icon = ICONS[name as keyof typeof ICONS] ?? Circle;
          return (
            <div key={name} className="flex w-24 flex-col items-center gap-1 rounded-md border p-2" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
              <Icon size={18} aria-hidden />
              <span className="w-full truncate text-center text-[10px] text-[light-dark(#52525b,#a1a1aa)]">{name}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export const docsComponents: Record<string, (props: any) => ReactNode> = {
  Meta,
  Title,
  Subtitle,
  Description,
  Primary,
  Stories,
  Canvas,
  Story,
  Source,
  Controls,
  ColorPalette,
  IconGallery,
};
