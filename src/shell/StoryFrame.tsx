import type { ReactNode } from 'react';
import type { Backdrop, StoryGlobals, Theme } from '../stories/types';
import { readBackground, readViewport } from './toolbarGlobals.ts';

interface StoryFrameProps {
  theme: Theme;
  width: number;
  height: number;
  label: string;
  backdrop?: Backdrop;
  globals?: StoryGlobals;
  zoom?: number;
  storyId?: string;
  variantId?: string;
  storyKey?: string;
  children: ReactNode;
}

// base path（`--base /sb/` など）でも解決できるよう BASE_URL を前置する。
const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

const BACKDROP_SRC: Record<Backdrop, string> = {
  gradient: asset('backdrops/dawn.svg'),
  image: asset('backdrops/aurora.svg'),
};

function backgroundStyle(value: string): { background?: string; backgroundImage?: string; backgroundSize?: string } {
  if (/^(https?:|data:|blob:|\/|\.\/)/.test(value) || value.startsWith('url(')) {
    const image = value.startsWith('url(') ? value : `url(${JSON.stringify(value)})`;
    return { backgroundImage: image, backgroundSize: 'cover' };
  }
  return { background: value };
}

export function StoryFrame({
  theme,
  width,
  height,
  label,
  backdrop = 'gradient',
  globals = {},
  zoom = 1,
  storyId,
  variantId,
  storyKey,
  children,
}: StoryFrameProps) {
  const viewport = readViewport(globals);
  const background = readBackground(globals);
  const measure = globals.measure === true;
  const outline = globals.outline === true;
  const bodyWidth = viewport.width ?? width;
  const bodyHeight = viewport.height ?? height;
  const useBackdrop = !background || background.value === 'default';
  return (
    <div
      className={`sc-frame${theme === 'dark' ? ' dark' : ''}`}
      data-theme={theme}
      data-viewport={viewport.value}
      data-viewport-rotated={viewport.isRotated ? '1' : undefined}
      data-backgrounds={background ? (background.grid ? 'grid' : 'solid') : 'default'}
      data-measure={measure ? '1' : undefined}
      data-outline={outline ? '1' : undefined}
      data-zoom={zoom}
      data-story-id={storyId}
      data-variant-id={variantId}
      data-story-key={storyKey}
    >
      <div className="sc-frame-label">{label}</div>
      <div
        className={`sc-frame-body${background?.grid ? ' sc-frame-grid' : ''}`}
        style={{
          width: bodyWidth,
          height: bodyHeight,
          transform: zoom === 1 ? undefined : `scale(${zoom})`,
          ...(useBackdrop ? {} : backgroundStyle(background.value)),
        }}
      >
        {useBackdrop ? (
          <img
            className="sc-frame-backdrop"
            data-glisse-backdrop=""
            src={BACKDROP_SRC[backdrop]}
            alt=""
            draggable={false}
          />
        ) : null}
        {measure && (
          <div className="sc-frame-measure" data-testid="frame-measure">
            {bodyWidth} × {bodyHeight}
          </div>
        )}
        <div className={`sc-frame-content${outline ? ' sc-outline' : ''}`}>{children}</div>
      </div>
    </div>
  );
}
