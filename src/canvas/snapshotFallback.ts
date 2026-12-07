import type { GpuCanvasOptions } from './adapter';

export const snapshotFallback: NonNullable<GpuCanvasOptions['snapshotFallback']> = async (node, { scale }) => {
  const { snapdom } = await import('@zumer/snapdom');
  const drawn = await snapdom.toCanvas(node, { scale, dpr: 1 });
  return drawn.getContext('2d')!.getImageData(0, 0, drawn.width, drawn.height);
};