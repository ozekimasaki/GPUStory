import type { ReactNode } from 'react';
import type { Backdrop, Theme } from '../stories/types';

interface StoryFrameProps {
  theme: Theme;
  width: number;
  height: number;
  label: string;
  backdrop?: Backdrop;
  children: ReactNode;
}

const BACKDROP_SRC: Record<Backdrop, string> = {
  gradient: '/backdrops/dawn.svg',
  image: '/backdrops/aurora.svg',
};

export function StoryFrame({ theme, width, height, label, backdrop = 'gradient', children }: StoryFrameProps) {
  return (
    <div className={`sc-frame${theme === 'dark' ? ' dark' : ''}`} data-theme={theme}>
      <div className="sc-frame-label">{label}</div>
      <div className="sc-frame-body" style={{ width, height }}>
        <img
          className="sc-frame-backdrop"
          data-glisse-backdrop=""
          src={BACKDROP_SRC[backdrop]}
          alt=""
          draggable={false}
        />
        <div className="sc-frame-content">{children}</div>
      </div>
    </div>
  );
}