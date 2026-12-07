import { easeInOut, fitCamera } from './adapter';
import type { Camera, GpuCanvas, Rect } from './adapter';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function lerpCamera(a: Camera, b: Camera, t: number): Camera {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), t)),
  };
}

export function fitBounds(bounds: Rect, viewportWidth: number, viewportHeight: number, padding = 96): Camera {
  return fitCamera(bounds, viewportWidth, viewportHeight, padding);
}

export function flyTo(canvas: GpuCanvas, target: Camera, duration = 600): Promise<void> {
  const from = canvas.getCamera();
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      canvas.setCamera(lerpCamera(from, target, easeInOut(t)));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}