import { diffImages, toBlob } from '../canvas/adapter';
import type { GpuCanvas, Rect } from '../canvas/adapter';
import type { StoryInstance } from '../stories/types';
import type { BaselineMeta } from '../../vite/baselines';
import { envInfo } from './memory';
import { publish } from './report';
import { hasDevServer } from '../devServer';
import { agentFetch } from '../agent/http';

const API = '/__storycanvas/baselines';

export interface BaselineDiffEntry {
  key: string;
  baselineId: string;
  changed: number;
  total: number;
  bounds: Rect | null;
  beforeUrl: string;
  afterUrl: string;
  diffUrl: string;
}

export interface BaselineCompareResult {
  label: string;
  count: number;
  changedCount: number;
  totalMs: number;
  entries: BaselineDiffEntry[];
  env: ReturnType<typeof envInfo>;
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-');

async function urlOf(img: ImageData): Promise<string> {
  return URL.createObjectURL(await toBlob(img));
}

export async function listBaselines(): Promise<BaselineMeta[]> {
  // 静的ビルドには baseline API が無い（404 を出さない）。
  if (!hasDevServer()) return [];
  const r = await agentFetch(`${API}/`);
  if (!r.ok) throw new Error(`list baselines: ${r.status}`);
  const j = (await r.json()) as { baselines: BaselineMeta[] };
  return j.baselines;
}

export async function saveBaseline(
  canvas: GpuCanvas,
  inst: StoryInstance,
  nodeEl: HTMLElement,
  label: string,
  mutation: number,
): Promise<BaselineMeta> {
  const img = await canvas.snapshot(nodeEl, { scale: 1 });
  const blob = await toBlob(img);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const meta: BaselineMeta = {
    id: `${slug(inst.key)}__${slug(label)}`,
    key: inst.key,
    storyId: inst.storyId,
    variantId: inst.variantId,
    label,
    theme: inst.theme,
    width: inst.width,
    mutation,
    scale: 1,
    pxWidth: img.width,
    pxHeight: img.height,
    createdAt: new Date().toISOString(),
  };
  const r = await agentFetch(`${API}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ meta, pngBase64: btoa(bin) }),
  });
  if (!r.ok) throw new Error(`save baseline: ${await r.text()}`);
  return meta;
}

export async function deleteBaseline(id: string): Promise<void> {
  const r = await agentFetch(`${API}/${id}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`delete baseline: ${r.status}`);
}

export async function loadBaselineImage(id: string): Promise<ImageData> {
  const r = await agentFetch(`${API}/${id}`);
  if (!r.ok) throw new Error(`load baseline: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob());
  const cv = document.createElement('canvas');
  cv.width = bmp.width;
  cv.height = bmp.height;
  const cx = cv.getContext('2d')!;
  cx.drawImage(bmp, 0, 0);
  return cx.getImageData(0, 0, cv.width, cv.height);
}

export async function compareBaselines(
  canvas: GpuCanvas,
  instances: readonly StoryInstance[],
  label: string,
): Promise<BaselineCompareResult> {
  const t0 = performance.now();
  const metas = (await listBaselines()).filter((m) => m.label === label);
  const entries: BaselineDiffEntry[] = [];
  let changedCount = 0;
  for (const m of metas) {
    const inst = instances.find((i) => i.key === m.key);
    if (!inst) continue;
    const el = canvas.getNodes().find((e) => {
      const r = canvas.getNodeRect(e);
      return r && Math.abs(r.x - inst.rect.x) < 1 && Math.abs(r.y - inst.rect.y) < 1;
    });
    if (!el) continue;
    const before = await loadBaselineImage(m.id);
    const after = await canvas.snapshot(el, { scale: 1 });
    const d = diffImages(before, after, { threshold: 8 });
    if (d.changed > 0) changedCount++;
    const withUrls = entries.length < 12;
    entries.push({
      key: m.key,
      baselineId: m.id,
      changed: d.changed,
      total: d.total,
      bounds: d.bounds,
      beforeUrl: withUrls ? await urlOf(before) : '',
      afterUrl: withUrls ? await urlOf(after) : '',
      diffUrl: withUrls ? await urlOf(d.image) : '',
    });
  }
  const result: BaselineCompareResult = {
    label,
    count: entries.length,
    changedCount,
    totalMs: Math.round(performance.now() - t0),
    entries,
    env: envInfo(),
  };
  publish('storycanvasBaseline', result);
  return result;
}