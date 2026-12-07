import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// ノード内ポータル: Storybook 風に document.body へ出す代わりに、
// セル内のホストへ送ることで gpucanvas の snapshot に含める。
export function StoryPortal({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setHost} className="sc-portal-host" data-toplayer-host="" />
      {host ? createPortal(children, host) : null}
    </>
  );
}
