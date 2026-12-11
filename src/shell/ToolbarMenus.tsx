import { type ReactNode } from 'react';
import {
  Check,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Ruler,
  ScanLine,
  Sun,
  ZoomIn,
} from 'lucide-react';
import type { GlobalTypes, StoryGlobals, StoryParameters } from '../stories/types';
import {
  backgroundOptions,
  readBackground,
  readViewport,
  VIEWPORT_PRESETS,
  ZOOM_LEVELS,
  type UiTheme,
} from './toolbarGlobals.ts';

const border = { borderColor: 'light-dark(#e4e4e7,#27272a)' };

interface MenuProps {
  id: string;
  label: string;
  icon: ReactNode;
  children: ReactNode;
  /** アイコンだけの trigger は 36px 幅・32px 高の押しやすい形にする。 */
  iconOnly?: boolean;
}

function closeMenu(event: { currentTarget: EventTarget & HTMLElement }): void {
  event.currentTarget.closest('details')?.removeAttribute('open');
}

function Menu({ id, label, icon, children, iconOnly = true }: MenuProps) {
  return (
    <details className="sc-menu relative shrink-0">
      <summary
        aria-label={label}
        title={label}
        data-testid={`toolbar-${id}`}
        className={`sc-menu-summary flex h-8 shrink-0 cursor-pointer list-none items-center gap-1 rounded-md border text-xs font-medium hover:bg-[light-dark(#f4f4f5,#27272a)] ${
          iconOnly ? 'w-9 justify-center px-0' : 'px-2'
        }`}
        style={border}
      >
        {icon}
      </summary>
      <div
        role="menu"
        aria-label={label}
        className="absolute right-0 top-10 z-30 min-w-44 rounded-lg border bg-[light-dark(#ffffff,#18181b)] p-1 shadow-xl"
        style={border}
      >
        {children}
      </div>
    </details>
  );
}

interface MenuItemProps {
  testId: string;
  checked?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  swatch?: string;
}

function MenuItem({ testId, checked = false, disabled = false, onClick, children, swatch }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      disabled={disabled}
      data-testid={testId}
      onClick={(event) => {
        if (disabled) return;
        onClick();
        closeMenu(event);
      }}
      className="flex min-h-8 w-full items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-[light-dark(#f4f4f5,#27272a)] disabled:opacity-40"
    >
      <span className="flex w-3.5 shrink-0 justify-center">
        {checked ? <Check size={12} aria-hidden /> : null}
      </span>
      {swatch !== undefined && (
        <span
          aria-hidden
          className="h-3 w-3 shrink-0 rounded-sm border"
          style={{ background: swatch, borderColor: 'light-dark(#d4d4d8,#3f3f46)' }}
        />
      )}
      <span className="truncate">{children}</span>
    </button>
  );
}

interface ToolbarMenusProps {
  globalTypes: GlobalTypes;
  globals: StoryGlobals;
  initialGlobals?: StoryGlobals;
  parameters?: StoryParameters;
  onGlobals: (patch: StoryGlobals) => void;
  uiTheme: UiTheme;
  onUiTheme: (theme: UiTheme) => void;
  zoom: number;
  onZoom: (zoom: number) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function ToolbarMenus({
  globalTypes,
  globals,
  initialGlobals,
  parameters,
  onGlobals,
  uiTheme,
  onUiTheme,
  zoom,
  onZoom,
  fullscreen,
  onFullscreen,
}: ToolbarMenusProps) {
  const effectiveGlobals = { ...(initialGlobals ?? {}), ...globals };
  const viewport = readViewport(effectiveGlobals);
  const background = readBackground(effectiveGlobals);
  const backgrounds = backgroundOptions(parameters);
  const measure = effectiveGlobals.measure === true;
  const outline = effectiveGlobals.outline === true;

  const customToolbars = Object.entries(globalTypes).flatMap(([key, globalType]) => {
    const toolbar = globalType.toolbar;
    const items = toolbar?.items;
    if (!items || items.length === 0) return [];
    const current = effectiveGlobals[key] ?? globalType.defaultValue ?? items[0]?.value;
    const selected = items.find((item) => sameValue(item.value, current));
    const title = toolbar?.title ?? globalType.name ?? key;
    return [{ key, title, items, current, selected, dynamicTitle: toolbar?.dynamicTitle === true }];
  });

  return (
    <>
      <Menu id="viewport" label="Viewport" icon={<Monitor size={13} aria-hidden />}>
        {VIEWPORT_PRESETS.map((preset) => (
          <MenuItem
            key={preset.value}
            testId={`toolbar-viewport-${preset.value}`}
            checked={viewport.value === preset.value}
            onClick={() => onGlobals({ viewport: { value: preset.value, isRotated: viewport.isRotated } })}
          >
            {preset.title}
            {preset.width !== undefined ? ` · ${preset.width}×${preset.height}` : ''}
          </MenuItem>
        ))}
        <MenuItem
          testId="toolbar-viewport-rotate"
          checked={viewport.isRotated}
          disabled={viewport.width === undefined}
          onClick={() => onGlobals({ viewport: { value: viewport.value, isRotated: !viewport.isRotated } })}
        >
          Rotate
        </MenuItem>
      </Menu>

      <Menu id="background" label="Background" icon={<ImageIcon size={13} aria-hidden />}>
        {backgrounds.map((option) => (
          <MenuItem
            key={option.value}
            testId={`toolbar-background-${option.value === 'default' ? 'default' : option.name.toLowerCase()}`}
            checked={(background?.value ?? 'default') === option.value}
            swatch={option.value === 'default' ? undefined : option.value}
            onClick={() => onGlobals({ backgrounds: { value: option.value, grid: background?.grid ?? false } })}
          >
            {option.name}
          </MenuItem>
        ))}
        <MenuItem
          testId="toolbar-background-grid"
          checked={background?.grid === true}
          onClick={() =>
            onGlobals({ backgrounds: { value: background?.value ?? 'transparent', grid: background?.grid !== true } })
          }
        >
          Grid
        </MenuItem>
      </Menu>

      <button
        type="button"
        aria-pressed={measure}
        aria-label="Measure"
        title="Measure"
        data-testid="toolbar-measure"
        onClick={() => onGlobals({ measure: !measure })}
        className={`flex h-8 w-9 shrink-0 items-center justify-center rounded-md border px-0 ${
          measure
            ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]'
            : 'hover:bg-[light-dark(#f4f4f5,#27272a)]'
        }`}
        style={border}
      >
        <Ruler size={13} aria-hidden />
      </button>
      <button
        type="button"
        aria-pressed={outline}
        aria-label="Outline"
        title="Outline"
        data-testid="toolbar-outline"
        onClick={() => onGlobals({ outline: !outline })}
        className={`flex h-8 w-9 shrink-0 items-center justify-center rounded-md border px-0 ${
          outline
            ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]'
            : 'hover:bg-[light-dark(#f4f4f5,#27272a)]'
        }`}
        style={border}
      >
        <ScanLine size={13} aria-hidden />
      </button>

      <Menu
        id="ui-theme"
        label="UI theme"
        icon={uiTheme === 'dark' ? <Moon size={13} aria-hidden /> : uiTheme === 'light' ? <Sun size={13} aria-hidden /> : <Monitor size={13} aria-hidden />}
      >
        <MenuItem testId="toolbar-ui-theme-system" checked={uiTheme === 'system'} onClick={() => onUiTheme('system')}>
          System
        </MenuItem>
        <MenuItem testId="toolbar-ui-theme-light" checked={uiTheme === 'light'} onClick={() => onUiTheme('light')}>
          Light
        </MenuItem>
        <MenuItem testId="toolbar-ui-theme-dark" checked={uiTheme === 'dark'} onClick={() => onUiTheme('dark')}>
          Dark
        </MenuItem>
      </Menu>

      <label className="flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-xs" style={border}>
        <ZoomIn size={13} aria-hidden />
        <span className="sr-only">Zoom</span>
        <select
          aria-label="Zoom"
          data-testid="toolbar-zoom"
          value={String(Math.round(zoom * 100))}
          onChange={(event) => onZoom(Number(event.target.value) / 100)}
          className="h-8 bg-transparent text-xs outline-none"
        >
          {ZOOM_LEVELS.map((level) => (
            <option key={level} value={String(Math.round(level * 100))}>
              {Math.round(level * 100)}%
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        aria-pressed={fullscreen}
        aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        data-testid="toolbar-fullscreen"
        onClick={onFullscreen}
        className="flex h-8 w-9 shrink-0 items-center justify-center rounded-md border px-0 hover:bg-[light-dark(#f4f4f5,#27272a)]"
        style={border}
      >
        {fullscreen ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />}
      </button>

      {customToolbars.map(({ key, title, items, current, selected, dynamicTitle }) => (
        <Menu
          key={key}
          id={`global-${key}`}
          label={title}
          iconOnly={false}
          icon={
            <span className="flex items-center gap-1 text-[11px]">
              <span>{title}</span>
              {dynamicTitle && <span className="text-[light-dark(#71717a,#a1a1aa)]">{selected?.title ?? String(current ?? '')}</span>}
            </span>
          }
        >
          {items.map((item, index) => (
            <MenuItem
              key={`${key}-${index}`}
              testId={`toolbar-global-${key}-${index}`}
              checked={sameValue(item.value, current)}
              onClick={() => onGlobals({ [key]: item.value })}
            >
              {item.title ?? String(item.value)}
            </MenuItem>
          ))}
        </Menu>
      ))}

      <span className="sr-only" data-testid="toolbar-global-types">
        {customToolbars.map((entry) => entry.key).join(',')}
      </span>
    </>
  );
}
