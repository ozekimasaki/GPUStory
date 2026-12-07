import { diffImages, toBlob } from '../canvas/adapter';
import type { GpuCanvas, ImageDiff } from '../canvas/adapter';
import type { StoryInstance } from '../stories/types';
import { envInfo } from './memory';
import { publish } from './report';

export interface VrtSample {
  key: string;
  changed: number;
  total: number;
  bounds: ImageDiff['bounds'];
  beforeUrl: string;
  afterUrl: string;
  diffUrl: string;
}

export interface VrtResult {
  mode: string;
  count: number;
  totalMs: number;
  baselineMs: number;
  settleMs: number;
  afterMs: number;
  diffMs: number;
  changedCount: number;
  changed: { key: string; changed: number; total: number; bounds: ImageDiff['bounds'] }[];
  samples: VrtSample[];
  env: ReturnType<typeof envInfo>;
}

async function waitSettle(canvas: GpuCanvas, timeoutMs: number): Promise<number> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const s = canvas.getStats();
    if (s.pending === 0 && (s.needs ?? []).every((n) => n === 0)) return Math.round(performance.now() - start);
    await new Promise((r) => setTimeout(r, 50));
  }
  return Math.round(performance.now() - start);
}

async function snapshotAll(canvas: GpuCanvas, els: HTMLElement[], concurrency = 4): Promise<ImageData[]> {
  const out: ImageData[] = new Array(els.length);
  let next = 0;
  const worker = async () => {
    while (next < els.length) {
      const i = next++;
      out[i] = await canvas.snapshot(els[i], { scale: 1 });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, els.length) }, worker));
  return out;
}

export async function runVrt(
  canvas: GpuCanvas,
  instances: StoryInstance[],
  count: number,
  mutate: () => void,
  restore: () => void,
): Promise<VrtResult> {
  const t0 = performance.now();
  const rects = instances.slice(0, count);
  const elements = canvas.getNodes();
  const pairs = rects
    .map((inst) => ({
      inst,
      el: elements.find((e) => {
        const r = canvas.getNodeRect(e);
        return r && Math.abs(r.x - inst.rect.x) < 1 && Math.abs(r.y - inst.rect.y) < 1;
      }),
    }))
    .filter((p): p is { inst: StoryInstance; el: HTMLElement } => !!p.el);

  const tb = performance.now();
  const before = await snapshotAll(canvas, pairs.map((p) => p.el));
  const baselineMs = performance.now() - tb;

  mutate();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  canvas.invalidate();
  const settleMs = await waitSettle(canvas, 4000);

  const ta = performance.now();
  const after = await snapshotAll(canvas, pairs.map((p) => p.el));
  const afterMs = performance.now() - ta;

  const td = performance.now();
  const changed: VrtResult['changed'] = [];
  const diffs: ImageDiff[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const d = diffImages(before[i], after[i], { threshold: 8 });
    diffs.push(d);
    if (d.changed > 0) changed.push({ key: pairs[i].inst.key, changed: d.changed, total: d.total, bounds: d.bounds });
  }
  const diffMs = performance.now() - td;

  const samples: VrtSample[] = [];
  for (let i = 0; i < pairs.length && samples.length < 12; i++) {
    if (diffs[i].changed === 0) continue;
    const [beforeUrl, afterUrl, diffUrl] = await Promise.all([
      toBlob(before[i]).then(URL.createObjectURL),
      toBlob(after[i]).then(URL.createObjectURL),
      toBlob(diffs[i].image).then(URL.createObjectURL),
    ]);
    samples.push({
      key: pairs[i].inst.key,
      changed: diffs[i].changed,
      total: diffs[i].total,
      bounds: diffs[i].bounds,
      beforeUrl,
      afterUrl,
      diffUrl,
    });
  }
  restore();

  const result: VrtResult = {
    mode: canvas.getStats().mode,
    count: pairs.length,
    totalMs: Math.round(performance.now() - t0),
    baselineMs: Math.round(baselineMs),
    settleMs,
    afterMs: Math.round(afterMs),
    diffMs: Math.round(diffMs),
    changedCount: changed.length,
    changed,
    samples,
    env: envInfo(),
  };
  publish('storycanvasVrt', result);
  return result;
}