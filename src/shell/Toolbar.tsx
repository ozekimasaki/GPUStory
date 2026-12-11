import { Fragment, useEffect, type ReactNode, type RefObject } from 'react';
import { Ellipsis, Layers, Magnet, Maximize, PanelLeft, Pencil, RotateCcw, Search } from 'lucide-react';
import type { StorycanvasPlugin } from '../plugins/types';
import { useMedia } from './useMedia';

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
  /** addon が manager に寄与する tool。 */
  extra?: ReactNode;
  /** toolbar globals（viewport / background / theme など）。 */
  view?: ReactNode;
}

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
  view,
}: ToolbarProps) {
  // 幅に応じて主操作を畳む。畳んだ操作は「その他」メニューに移し、
  // どの幅でも実ポインタで届く状態を保つ（重複 id を避けるため条件描画）。
  const smUp = useMedia('(min-width: 640px)');
  const lgUp = useMedia('(min-width: 1100px)');
  const searchHint = useMedia('(hover: hover)');

  // 開いているメニューの外側を押したら閉じる。
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      document.querySelectorAll<HTMLDetailsElement>('.sc-header details[open]').forEach((details) => {
        if (!details.contains(target)) details.removeAttribute('open');
      });
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const modeButton = (value: ModeSetting, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={modeSetting === value}
      data-testid={`toolbar-mode-${value}`}
      onClick={() => onMode(value)}
      className="sc-ctl px-3 text-xs"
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
    options: { full?: boolean; iconOnly?: boolean } = {},
  ) => {
    const iconOnly = options.iconOnly === true;
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={pressed}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        data-testid={testId ? `toolbar-${testId}` : undefined}
        className={`sc-ctl ${iconOnly ? 'sc-ctl-icon' : ''} ${options.full ? 'w-full justify-start' : ''}`}
      >
        {icon}
        {!iconOnly && <span>{label}</span>}
      </button>
    );
  };

  const modeGroup = (
    <div className="sc-mode" role="group" aria-label="描画モード">
      {modeButton('gpu', 'GPU')}
      {modeButton('dom', 'DOM')}
      {modeButton('auto', 'Auto')}
    </div>
  );

  const exportPlugin = plugins.find((plugin) => plugin.id === 'export');
  const ExportIcon = exportPlugin?.icon;

  const coreActions = (full: boolean) => {
    const iconOnly = full ? false : !lgUp;
    return (
      <>
        {actionButton('Fit', <Maximize size={14} aria-hidden />, onFit, false, undefined, 'fit', { full, iconOnly })}
        {actionButton('Edit', <Pencil size={14} aria-hidden />, onToggleEdit, false, editOn, 'edit', { full, iconOnly })}
        {editOn &&
          actionButton(snapOn ? 'Snap' : 'Snap off', <Magnet size={14} aria-hidden />, onToggleSnap, false, snapOn, 'snap', {
            full,
            iconOnly,
          })}
        {editOn &&
          actionButton(resetArmed ? 'Reset?' : 'Reset', <RotateCcw size={14} aria-hidden />, onReset, !canReset && !resetArmed, undefined, 'reset', {
            full,
            iconOnly,
          })}
        {actionButton('LOD', <Layers size={14} aria-hidden />, onToggleLod, false, lodOn, 'lod', { full, iconOnly })}
        {exportPlugin &&
          actionButton(
            exportPlugin.title,
            ExportIcon ? <ExportIcon size={14} aria-hidden /> : null,
            () => onPlugin(exportPlugin.id),
            busy && !!exportPlugin.onActivate,
            openIds.has(exportPlugin.id),
            `plugin-${exportPlugin.id}`,
            { full, iconOnly },
          )}
      </>
    );
  };

  return (
    <header
      data-testid="toolbar"
      className="sc-header fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 border-b px-3"
      style={{ borderColor: 'light-dark(#e4e4e7, #27272a)' }}
    >
      <span className="hidden shrink-0 text-sm font-semibold tracking-tight sm:inline">StoryCanvas</span>
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-pressed={sidebarOpen}
        aria-label={sidebarOpen ? 'ストーリー一覧を閉じる' : 'ストーリー一覧を開く'}
        title={sidebarOpen ? 'ストーリー一覧を閉じる' : 'ストーリー一覧を開く'}
        data-testid="toolbar-sidebar"
        className="sc-ctl sc-ctl-icon"
      >
        <PanelLeft size={15} aria-hidden />
      </button>
      <div className="relative min-w-0 max-sm:flex-1">
        <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[light-dark(#71717a,#a1a1aa)]" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="セル検索"
          aria-label="セル検索"
          title={searchHint ? 'セル検索（/）' : undefined}
          data-testid="toolbar-search"
          className="sc-search w-56 pl-8 pr-2 max-md:w-44 max-sm:w-full"
        />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {smUp && modeGroup}
        {smUp && coreActions(false)}
        {lgUp && view}
        <div className="flex items-center gap-2">
          <details className="sc-menu relative shrink-0">
            <summary
              data-testid="toolbar-more"
              aria-label="その他のツールと表示設定"
              title="その他のツールと表示設定"
              className="sc-ctl sc-ctl-icon relative cursor-pointer list-none"
            >
              <Ellipsis size={16} aria-hidden />
              {activeTags.length > 0 && <span className="sc-dot" aria-hidden />}
            </summary>
            <div className="sc-more-panel" role="group" aria-label="その他のツールと表示設定">
              {!smUp && (
                <section>
                  <h2 className="sc-more-heading">描画モード</h2>
                  <div className="flex flex-col gap-2">{modeGroup}</div>
                </section>
              )}
              {!smUp && (
                <section>
                  <h2 className="sc-more-heading">操作</h2>
                  <div className="flex flex-col gap-2">{coreActions(true)}</div>
                </section>
              )}
              {tags.length > 0 && (
                <section>
                  <h2 className="sc-more-heading">タグ</h2>
                  <div className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={activeTags.includes(tag)}
                        data-testid={`toolbar-tag-${tag}`}
                        onClick={() => onToggleTag(tag)}
                        className="sc-chip"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section>
                <h2 className="sc-more-heading">ツール</h2>
                <div className="flex flex-col gap-2">
                  {plugins
                    .filter((plugin) => plugin.id !== 'export')
                    .map((plugin) => {
                      const Icon = plugin.icon;
                      return (
                        <Fragment key={plugin.id}>
                          {actionButton(
                            plugin.title,
                            Icon ? <Icon size={14} aria-hidden /> : null,
                            () => onPlugin(plugin.id),
                            busy && !!plugin.onActivate,
                            openIds.has(plugin.id),
                            `plugin-${plugin.id}`,
                            { full: true },
                          )}
                        </Fragment>
                      );
                    })}
                  {extra}
                </div>
              </section>
              {!lgUp && view && (
                <section>
                  <h2 className="sc-more-heading">表示</h2>
                  <div className="sc-more-view">{view}</div>
                </section>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
