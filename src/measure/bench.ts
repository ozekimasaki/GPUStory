import { easeInOut } from '../canvas/adapter';
import type { Camera, GpuCanvas, Rect } from '../canvas/adapter';
import { lerpCamera } from '../canvas/camera';
import { envInfo, heapMB } from './memory';
import { publish } from './report';

export interface BenchResult {
  mode: string;
  nodes: number;
  frames: number;
  avgFps: number;
  p50Ms: number;
  p95Ms: number;
  jankPercent: number;
  durationMs: number;
  mountMs: number | null;
  settleMs: number | null;
  heapBeforeMB: number | null;
  heapAfterMB: number | null;
  atlasLayersUsed: number;
  lostPixels: number;
  waypoints: { index: number; frames: number; avgFps: number; p95Ms: number }[];
  env: ReturnType<typeof envInfo>;
}

interface Waypoint {
  camera: Camera;
  moveMs: number;
  holdMs: number;
}

const percentile = (sorted: number[], p: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0;

export async function runBench(
  canvas: GpuCanvas,
  bounds: Rect,
  sections: { rect: Rect }[],
  targets: Rect[],
  mountMs: number | null,
  settleMs: number | null,
): Promise<BenchResult> {
  const vw = canvas.surface.clientWidth;
  const vh = canvas.surface.clientHeight;
  const center = (r: Rect, zoom: number): Camera => ({
    x: r.x + r.width / 2 - vw / 2 / zoom,
    y: r.y + r.height / 2 - vh / 2 / zoom,
    zoom,
  });
  const overview = center(bounds, Math.min(vw / bounds.width, vh / bounds.height) * 0.9);

  const waypoints: Waypoint[] = [
    { camera: overview, moveMs: 0, holdMs: 2000 },
    { camera: center(sections[0]?.rect ?? bounds, 0.6), moveMs: 3000, holdMs: 1500 },
    { camera: center(sections[Math.min(3, sections.length - 1)]?.rect ?? bounds, 0.6), moveMs: 4000, holdMs: 1000 },
    { camera: center(targets[0] ?? bounds, 1.2), moveMs: 3000, holdMs: 1500 },
    { camera: center(targets[0] ?? bounds, 5), moveMs: 3000, holdMs: 1500 },
    { camera: center(targets[1] ?? bounds, 1.5), moveMs: 3000, holdMs: 1000 },
    { camera: overview, moveMs: 4000, holdMs: 2000 },
  ];

  const heapBeforeMB = heapMB();
  const deltas: number[] = [];
  const waypointsOut: BenchResult['waypoints'] = [];
  let segDeltas: number[] = [];
  const start = performance.now();
  let wpIndex = 0;
  let wpStart = start;
  let from = canvas.getCamera();
  let last = start;
  let sweepDone = false;

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const delta = now - last;
      deltas.push(delta);
      segDeltas.push(delta);
      last = now;
      const wp = waypoints[wpIndex];
      const elapsed = now - wpStart;
      if (elapsed < wp.moveMs) {
        canvas.setCamera(lerpCamera(from, wp.camera, easeInOut(elapsed / wp.moveMs)));
      } else {
        canvas.setCamera(wp.camera);
        if (!sweepDone && wpIndex === 4) {
          sweepDone = true;
          const view = canvas.getNodesIn({
            x: wp.camera.x,
            y: wp.camera.y,
            width: vw / wp.camera.zoom,
            height: vh / wp.camera.zoom,
          });
          canvas.setSelection(view.slice(0, 12));
        }
        if (elapsed >= wp.moveMs + wp.holdMs) {
          const segSorted = [...segDeltas].sort((a, b) => a - b);
          const segSum = segDeltas.reduce((a, b) => a + b, 0);
          waypointsOut.push({
            index: wpIndex,
            frames: segDeltas.length,
            avgFps: segSum ? Math.round((segDeltas.length / segSum) * 1000 * 10) / 10 : 0,
            p95Ms: Math.round(percentile(segSorted, 0.95) * 100) / 100,
          });
          segDeltas = [];
          wpIndex++;
          wpStart = now;
          from = canvas.getCamera();
          if (wpIndex >= waypoints.length) {
            canvas.setSelection([]);
            resolve();
            return;
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const durationMs = performance.now() - start;
  const sorted = [...deltas].sort((a, b) => a - b);
  const sum = deltas.reduce((a, b) => a + b, 0);
  const stats = canvas.getStats();
  const result: BenchResult = {
    mode: stats.mode,
    nodes: stats.nodes,
    frames: deltas.length,
    avgFps: Math.round((deltas.length / sum) * 1000 * 10) / 10,
    p50Ms: Math.round(percentile(sorted, 0.5) * 100) / 100,
    p95Ms: Math.round(percentile(sorted, 0.95) * 100) / 100,
    jankPercent: Math.round((deltas.filter((d) => d > 20).length / deltas.length) * 1000) / 10,
    durationMs: Math.round(durationMs),
    mountMs,
    settleMs,
    heapBeforeMB,
    heapAfterMB: heapMB(),
    atlasLayersUsed: stats.atlasLayersUsed,
    lostPixels: stats.lostPixels ?? 0,
    waypoints: waypointsOut,
    env: envInfo(),
  };
  publish('storycanvasBench', result);
  return result;
}