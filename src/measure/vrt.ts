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
  pairMs: number;
  baselineMs: number;
  mutateMs: number;
  settleMs: number;
  afterMs: number;
  diffMs: number;
  sampleMs: number;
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

// GPU snapshot は requestPaint でまとめて readback される。4 並列では
// 100 セルで baseline / after が 2〜5 秒かかり、10 秒予算を圧迫するため 8 並列にする。
const SNAPSHOT_CONCURRENCY = 8;

async function snapshotAll(canvas: GpuCanvas, els: HTMLElement[], concurrency = SNAPSHOT_CONCURRENCY): Promise<ImageData[]> {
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
  const pairMs = tb - t0;
  const before = await snapshotAll(canvas, pairs.map((p) => p.el));
  const baselineMs = performance.now() - tb;

  const tm = performance.now();
  mutate();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  canvas.invalidate();
  const mutateMs = performance.now() - tm;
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

  // サンプル PNG は 1 件ずつ 3 枚ずつ直列化すると 12 件で 2〜3 秒かかる。
  // 12 件ぶんをまとめて並列化し、合成時間を待ち時間から外す。
  const ts = performance.now();
  const chosen: { inst: StoryInstance; index: number }[] = [];
  for (let i = 0; i < pairs.length && chosen.length < 12; i++) {
    if (diffs[i].changed === 0) continue;
    chosen.push({ inst: pairs[i].inst, index: i });
  }
  const samples: VrtSample[] = await Promise.all(
    chosen.map(async ({ inst, index }) => {
      const [beforeUrl, afterUrl, diffUrl] = await Promise.all([
        toBlob(before[index]).then(URL.createObjectURL),
        toBlob(after[index]).then(URL.createObjectURL),
        toBlob(diffs[index].image).then(URL.createObjectURL),
      ]);
      return {
        key: inst.key,
        changed: diffs[index].changed,
        total: diffs[index].total,
        bounds: diffs[index].bounds,
        beforeUrl,
        afterUrl,
        diffUrl,
      };
    }),
  );
  const sampleMs = performance.now() - ts;
  restore();

  const result: VrtResult = {
    mode: canvas.getStats().mode,
    count: pairs.length,
    totalMs: Math.round(performance.now() - t0),
    pairMs: Math.round(pairMs),
    baselineMs: Math.round(baselineMs),
    mutateMs: Math.round(mutateMs),
    settleMs,
    afterMs: Math.round(afterMs),
    diffMs: Math.round(diffMs),
    sampleMs: Math.round(sampleMs),
    changedCount: changed.length,
    changed,
    samples,
    env: envInfo(),
  };
  publish('storycanvasVrt', result);
  return result;
}