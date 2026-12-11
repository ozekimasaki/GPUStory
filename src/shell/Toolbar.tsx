import { Fragment, type ReactNode, type RefObject } from 'react';
import { Layers, Magnet, Maximize, PanelLeft, Pencil, RotateCcw, Search } from 'lucide-react';
import type { StorycanvasPlugin } from '../plugins/types';

export type ModeSetting = 'auto' | 'gpu' | 'dom';

interface ToolbarProps {
  query: string;
  onQuery: (q: string) => void;
  tags: string[];
  activeTags: string[];
  onToggleTag: (t: string) => void;
  modeSetting: ModeSetting;
  onMode: (m: ModeSetting) => void;
  onFit: () => void;
  busy: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  plugins: readonly StorycanvasPlugin[];
  openIds: ReadonlySet<string>;
  onPlugin: (id: string) => void;
  lodOn: boolean;
  onToggleLod: () => void;
  editOn: boolean;
  onToggleEdit: () => void;
  snapOn: boolean;
  onToggleSnap: () => void;
  resetArmed: boolean;
  canReset: boolean;
  onReset: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  extra?: ReactNode;
}

const border = { borderColor: 'light-dark(#e4e4e7,#27272a)' };

export function Toolbar({
  query,
  onQuery,
  tags,
  activeTags,
  onToggleTag,
  modeSetting,
  onMode,
  onFit,
  busy,
  searchRef,
  plugins,
  openIds,
  onPlugin,
  lodOn,
  onToggleLod,
  editOn,
  onToggleEdit,
  snapOn,
  onToggleSnap,
  resetArmed,
  canReset,
  onReset,
  sidebarOpen,
  onToggleSidebar,
  extra,
}: ToolbarProps) {
  const modeButton = (value: ModeSetting, label: string) => (
    <button
      type="button"
      aria-pressed={modeSetting === value}
      data-testid={`toolbar-mode-${value}`}
      onClick={() => onMode(value)}
      className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
        modeSetting === value
          ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]'
          : 'text-[light-dark(#52525b,#a1a1aa)] hover:bg-[light-dark(#e4e4e7,#27272a)]'
      }`}
    >
      {label}
    </button>
  );

  const actionButton = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    disabled = false,
    pressed?: boolean,
    testId?: string,
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      data-testid={testId ? `toolbar-${testId}` : undefined}
      className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-[light-dark(#f4f4f5,#27272a)] disabled:opacity-40 ${
        pressed ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]' : ''
      }`}
      style={border}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <header
      data-testid="toolbar"
      className="fixed inset-x-0 top-0 z-10 flex h-12 items-center gap-2 overflow-x-auto border-b px-3"
      style={{ background: 'light-dark(#ffffff, #111113)', borderColor: 'light-dark(#e4e4e7, #27272a)' }}
    >
      <span className="shrink-0 text-sm font-semibold tracking-tight">StoryCanvas</span>
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-pressed={sidebarOpen}
        aria-label={sidebarOpen ? 'ストーリー一覧を閉じる' : 'ストーリー一覧を開く'}
        title={sidebarOpen ? 'ストーリー一覧を閉じる' : 'ストーリー一覧を開く'}
        data-testid="toolbar-sidebar"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
          sidebarOpen
            ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]'
            : 'text-[light-dark(#52525b,#a1a1aa)] hover:bg-[light-dark(#e4e4e7,#27272a)]'
        }`}
      >
        <PanelLeft size={14} aria-hidden />
      </button>
      <div className="relative shrink-0">
        <Search size={13} aria-hidden className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[light-dark(#71717a,#a1a1aa)]" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="セル検索"
          aria-label="セル検索"
          data-testid="toolbar-search"
          className="h-7 w-44 rounded-md border bg-transparent pl-7 pr-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[light-dark(#a1a1aa,#52525b)]"
          style={border}
        />
      </div>
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="タグフィルタ">
        {tags.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={activeTags.includes(t)}
            data-testid={`toolbar-tag-${t}`}
            onClick={() => onToggleTag(t)}
            className={`h-6 shrink-0 rounded-full border px-2 text-[11px] font-medium transition-colors ${
              activeTags.includes(t)
                ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]'
                : 'text-[light-dark(#52525b,#a1a1aa)] hover:bg-[light-dark(#f4f4f5,#27272a)]'
            }`}
            style={border}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5" style={border} role="group" aria-label="描画モード">
        {modeButton('gpu', 'GPU')}
        {modeButton('dom', 'DOM')}
        {modeButton('auto', 'Auto')}
      </div>
      {actionButton('Fit', <Maximize size={13} aria-hidden />, onFit, false, undefined, 'fit')}
      {actionButton('Edit', <Pencil size={13} aria-hidden />, onToggleEdit, false, editOn, 'edit')}
      {editOn && actionButton(snapOn ? 'Snap' : 'Snap off', <Magnet size={13} aria-hidden />, onToggleSnap, false, snapOn, 'snap')}
      {editOn && actionButton(resetArmed ? 'Reset?' : 'Reset', <RotateCcw size={13} aria-hidden />, onReset, !canReset && !resetArmed, undefined, 'reset')}
      {actionButton('LOD', <Layers size={13} aria-hidden />, onToggleLod, false, lodOn, 'lod')}
      {plugins.map((plugin) => {
        const Icon = plugin.icon;
        return (
          <Fragment key={plugin.id}>
            {actionButton(
              plugin.title,
              Icon ? <Icon size={13} aria-hidden /> : null,
              () => onPlugin(plugin.id),
              busy && !!plugin.onActivate,
              openIds.has(plugin.id),
              `plugin-${plugin.id}`,
            )}
          </Fragment>
        );
      })}
      {extra}
    </header>
  );
}