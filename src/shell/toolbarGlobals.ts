import type { StoryGlobals, StoryParameters } from '../stories/types';
import { isPlainObject } from '../stories/parameters.ts';

export interface ViewportPreset {
  value: string;
  title: string;
  width?: number;
  height?: number;
}

/** Storybook の viewport プリセットに合わせた最小セット。 */
export const VIEWPORT_PRESETS: readonly ViewportPreset[] = [
  { value: 'responsive', title: 'Responsive' },
  { value: 'mobile', title: 'Mobile', width: 375, height: 667 },
  { value: 'tablet', title: 'Tablet', width: 768, height: 1024 },
  { value: 'desktop', title: 'Desktop', width: 1280, height: 800 },
];

export interface ViewportState {
  value: string;
  isRotated: boolean;
  width?: number;
  height?: number;
}

function readRotated(raw: Record<string, unknown>): boolean {
  return raw.isRotated === true || raw.rotated === true;
}

export function readViewport(
  globals: StoryGlobals,
  presets: readonly ViewportPreset[] = VIEWPORT_PRESETS,
): ViewportState {
  const raw = globals.viewport;
  if (!isPlainObject(raw)) return { value: 'responsive', isRotated: false };
  const value = typeof raw.value === 'string' ? raw.value : 'responsive';
  const isRotated = readRotated(raw);
  const preset = presets.find((p) => p.value === value);
  if (!preset || preset.width === undefined || preset.height === undefined) {
    return { value, isRotated };
  }
  return {
    value,
    isRotated,
    width: isRotated ? preset.height : preset.width,
    height: isRotated ? preset.width : preset.height,
  };
}

export interface BackgroundOption {
  name: string;
  value: string;
}

export const DEFAULT_BACKGROUNDS: readonly BackgroundOption[] = [
  { name: 'Default', value: 'default' },
  { name: 'Light', value: '#ffffff' },
  { name: 'Dark', value: '#1a1a1a' },
  { name: 'Transparent', value: 'transparent' },
];

export interface BackgroundState {
  value: string;
  grid: boolean;
}

/** `backgrounds` global が無いときは null（フレーム既定の背景を使う）。 */
export function readBackground(globals: StoryGlobals): BackgroundState | null {
  if (!('backgrounds' in globals)) return null;
  const raw = globals.backgrounds;
  if (!isPlainObject(raw)) return { value: 'transparent', grid: false };
  return {
    value: typeof raw.value === 'string' ? raw.value : 'transparent',
    grid: raw.grid === true,
  };
}

/** preview/meta の parameters.backgrounds.values を検証して使う。 */
export function backgroundOptions(parameters: StoryParameters | undefined): BackgroundOption[] {
  const out: BackgroundOption[] = [];
  const seen = new Set<string>();
  const add = (option: BackgroundOption) => {
    if (!option.value || seen.has(option.value)) return;
    seen.add(option.value);
    out.push(option);
  };
  for (const option of DEFAULT_BACKGROUNDS) add({ ...option });
  const raw = parameters?.backgrounds;
  const values = isPlainObject(raw) ? raw.values : undefined;
  if (Array.isArray(values)) {
    for (const item of values) {
      if (!isPlainObject(item) || typeof item.value !== 'string') continue;
      add({ name: typeof item.name === 'string' ? item.name : item.value, value: item.value });
    }
  }
  return out;
}

export type UiTheme = 'system' | 'light' | 'dark';

const UI_THEME_KEY = 'storycanvas.uiTheme';

export function readUiTheme(): UiTheme {
  try {
    const raw = localStorage.getItem(UI_THEME_KEY);
    return raw === 'light' || raw === 'dark' ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function saveUiTheme(theme: UiTheme): void {
  try {
    localStorage.setItem(UI_THEME_KEY, theme);
  } catch {
    // ストレージが使えない環境では表示だけ切り替える。
  }
}

export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.5, 2] as const;

export function readZoom(): number {
  try {
    const raw = Number(localStorage.getItem('storycanvas.zoom'));
    return (ZOOM_LEVELS as readonly number[]).includes(raw) ? raw : 1;
  } catch {
    return 1;
  }
}

export function saveZoom(zoom: number): void {
  try {
    localStorage.setItem('storycanvas.zoom', String(zoom));
  } catch {
    // 同上。
  }
}
