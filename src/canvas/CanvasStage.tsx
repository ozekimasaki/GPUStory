import type { ReactNode } from 'react';
import { GpuCanvas, CanvasNode } from 'gpucanvas/react';
import type { Camera, GpuCanvas as CanvasInstance, GpuCanvasMode } from './adapter';
import { snapshotFallback } from './snapshotFallback';

interface CanvasStageProps {
  mode: GpuCanvasMode;
  initialCamera?: Camera;
  background?: string;
  onReady: (canvas: CanvasInstance) => void;
  children: ReactNode;
}

export function CanvasStage({ mode, initialCamera, background, onReady, children }: CanvasStageProps) {
  return (
    <GpuCanvas
      mode={mode}
      camera={initialCamera}
      background={background}
      snapshotFallback={snapshotFallback}
      onReady={onReady}
      style={{ width: '100%', height: '100%' }}
    >
      {children}
    </GpuCanvas>
  );
}

export { CanvasNode };