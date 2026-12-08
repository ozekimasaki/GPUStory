import { createAgentView, createMarks, toBlob } from '../canvas/adapter';
import type { AgentElement, GpuCanvas, Marks, Point, Rect } from '../canvas/adapter';
import { dispatch } from '../core/index.ts';
import type { AgentCaps } from '../core/index.ts';
import type { PluginContext } from '../plugins/types';
import type { AgentRequest, AgentResult, AgentViewPayload, MarkRecord } from '../../vite/agent';
import type { MarkInput } from '../plugins/types';

export interface AgentBridgeOptions {
  canvas: GpuCanvas;
  bounds: () => Rect;
  nameOf: (el: Element) => string | null;
  ctx: () => PluginContext | null;
  onStatus?: (status: { ageMs: number; marks: number }) => void;
  onMarks?: (marks: MarkRecord[]) => void;
  base?: string;
}

export interface AgentBridge {
  publishNow(): void;
  publishSoon(): void;
  lastView(): AgentViewPayload | null;
  marks(): MarkRecord[];
  addMark(input: MarkInput): Promise<MarkRecord | null>;
  removeMark(id: string): Promise<boolean>;
  setResolved(id: string, resolved: boolean): Promise<boolean>;
  destroy(): void;
}

const BASE = '/__storycanvas/agent';

const json = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

function flatten(tree: readonly AgentElement[], out: AgentElement[] = []): AgentElement[] {
  for (const n of tree) {
    out.push(n);
    if (n.children) flatten(n.children, out);
  }
  return out;
}

const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

export function startAgentBridge(opts: AgentBridgeOptions): AgentBridge {
  const { canvas, bounds, nameOf, onStatus, onMarks } = opts;
  const base = opts.base ?? '';
  const view = createAgentView(canvas);
  let marks: Marks | null = createMarks(canvas);
  const records = new Map<string, MarkRecord>();
  const drawn = new Map<string, { remove(): void }>();
  let lastPayload: AgentViewPayload | null = null;
  let lastAt = 0;
  let timer: number | null = null;
  let poller: number | null = null;
  let stopped = false;

  const sync = () => {
    onStatus?.({ ageMs: lastAt ? Date.now() - lastAt : 0, marks: records.size });
    onMarks?.([...records.values()]);
  };

  const buildPayload = (): AgentViewPayload => {
    const stats = canvas.getStats();
    return {
      view: view.describe({ rect: bounds(), depth: 3, name: nameOf }),
      canvas: { mode: stats.mode, nodes: stats.nodes, zoom: canvas.getCamera().zoom },
      updatedAt: Date.now(),
    };
  };

  const publishNow = () => {
    if (stopped) return;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      const payload = buildPayload();
      lastPayload = payload;
      lastAt = payload.updatedAt;
      void fetch(`${base}${BASE}/view`, json(payload)).catch(() => {});
    } catch {
      // describe は canvas 未 ready で throw しうる。次の publish で再試行。
    }
    sync();
  };

  const publishSoon = () => {
    if (stopped || timer !== null) return;
    timer = window.setTimeout(publishNow, 800);
  };

  const targetOf = (record: MarkRecord): Element | Point | null => {
    const el = view.element(record.targetId);
    if (el) return el;
    const r = record.targetRect;
    return r ? ({ x: r.x + r.width, y: r.y } satisfies Point) : null;
  };

  const undraw = (id: string) => {
    drawn.get(id)?.remove();
    drawn.delete(id);
  };

  /** 解決済みは描かない。対象が消えていたら false（保存は済みなので消すのは呼び出し側の判断）。 */
  const draw = (record: MarkRecord): boolean => {
    undraw(record.id);
    if (record.resolved) return true;
    if (!marks) return false;
    const target = targetOf(record);
    if (!target) return false;
    const el = target instanceof Element ? target : null;
    let mark: { remove(): void } | null = null;
    if (record.kind === 'pin') {
      mark = marks.pin(target, { text: record.text, label: record.text });
    } else if (record.kind === 'note') {
      mark = el ? marks.note(el, record.text ?? '') : marks.pin(target, { text: record.text });
    } else if (record.kind === 'connect') {
      const toEl = record.toId ? view.element(record.toId) : null;
      if (toEl) mark = marks.connect(target, toEl, { label: record.text, dashed: true });
    }
    if (!mark) return false;
    drawn.set(record.id, mark);
    return true;
  };

  const applyRecord = (record: MarkRecord): boolean => {
    records.set(record.id, record);
    const ok = draw(record);
    sync();
    return ok;
  };

  const idOf = (el: Element): string | null => {
    const rect = canvas.getElementRect(el);
    if (!rect) return null;
    const tree = view.describe({ rect, depth: 8, name: nameOf });
    const hit = flatten(tree).find((n) => sameRect(n.rect, rect));
    return hit?.id ?? null;
  };

  const addMark = async (input: MarkInput): Promise<MarkRecord | null> => {
    let targetId = '';
    let targetRect: MarkRecord['targetRect'];
    const target = input.target;
    if (target instanceof Element) {
      const rect = canvas.getElementRect(target);
      if (!rect) return null;
      const id = idOf(target);
      // agent view に現れない要素（名前もテキストも無いラッパー）は点注釈に落とす。
      if (id) {
        targetId = id;
        targetRect = rect;
      } else {
        targetId = `point:${Math.round(rect.x + rect.width)}:${Math.round(rect.y)}`;
        targetRect = { x: rect.x + rect.width, y: rect.y, width: 0, height: 0 };
      }
    } else {
      const p =
        target ??
        canvas.screenToWorld({ x: canvas.surface.clientWidth / 2, y: canvas.surface.clientHeight / 2 });
      targetId = `point:${Math.round(p.x)}:${Math.round(p.y)}`;
      targetRect = { x: p.x, y: p.y, width: 0, height: 0 };
    }
    const record: MarkRecord = {
      id: crypto.randomUUID(),
      kind: input.kind,
      targetId,
      targetRect,
      toId: input.toId,
      text: input.text,
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    const r = await fetch(`${base}${BASE}/marks`, json({ mark: record }));
    if (!r.ok) return null;
    applyRecord(record);
    return record;
  };

  const removeMark = async (id: string): Promise<boolean> => {
    const r = await fetch(`${base}${BASE}/marks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok) return false;
    undraw(id);
    records.delete(id);
    sync();
    return true;
  };

  const setResolved = async (id: string, resolved: boolean): Promise<boolean> => {
    const record = records.get(id);
    if (!record) return false;
    const r = await fetch(`${base}${BASE}/marks/${encodeURIComponent(id)}`, json({ resolved }, 'PATCH'));
    if (!r.ok) return false;
    applyRecord({ ...record, resolved });
    return true;
  };

  const imageToPng = async (img: ImageData): Promise<string> => {
    const blob = await toBlob(img);
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  };

  const agentCaps = (): AgentCaps => ({
    view: buildPayload,
    element: (id) => view.element(id),
    capture: async (target, scale) => {
      const img = await view.capture(target === 'view' ? bounds() : target, { scale });
      return { pngBase64: await imageToPng(img), width: img.width, height: img.height };
    },
  });

  const exec = async (req: AgentRequest): Promise<AgentResult> => {
    try {
      if (req.kind === 'tool') {
        const ctx = opts.ctx();
        if (!ctx) return { id: req.id, ok: false, error: 'page not ready' };
        const result = await dispatch(req.name, req.arguments ?? {}, { page: { ctx, agent: agentCaps() } });
        return { id: req.id, ok: result.ok, result };
      }
      if (req.kind === 'mark:add') {
        return { id: req.id, ok: applyRecord(req.mark), count: records.size };
      }
      if (req.kind === 'mark:remove') {
        const known = records.delete(req.markId);
        undraw(req.markId);
        sync();
        return { id: req.id, ok: known, count: records.size };
      }
      return { id: (req as { id: string }).id, ok: false, error: 'unknown request' };
    } catch (e) {
      return { id: req.id, ok: false, error: String(e) };
    }
  };

  const tick = async () => {
    if (stopped) return;
    sync();
    if (document.hidden) return;
    try {
      const r = await fetch(`${base}${BASE}/requests`);
      if (!r.ok) return;
      const body = (await r.json()) as { requests: AgentRequest[] };
      for (const req of body.requests ?? []) {
        const result = await exec(req);
        await fetch(`${base}${BASE}/results/${req.id}`, json(result)).catch(() => {});
      }
    } catch {
      // dev サーバー不在（本番ビルド）では静かに止まる
    }
  };

  const boot = async () => {
    try {
      const r = await fetch(`${base}${BASE}/marks`);
      if (r.ok) {
        const body = (await r.json()) as { marks: MarkRecord[] };
        for (const record of body.marks ?? []) applyRecord(record);
      }
    } catch {
      // 同上
    }
    publishSoon();
  };

  void boot();
  poller = window.setInterval(() => void tick(), 500);

  (window as unknown as Record<string, unknown>).__scAgent = {
    publish: publishNow,
    view: () => lastPayload,
  };
  (window as unknown as Record<string, unknown>).__scMarks = {
    count: () => records.size,
    ids: () => [...records.keys()],
    records: () => [...records.values()],
  };

  return {
    publishNow,
    publishSoon,
    lastView: () => lastPayload,
    marks: () => [...records.values()],
    addMark,
    removeMark,
    setResolved,
    destroy() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      if (poller !== null) clearInterval(poller);
      timer = null;
      poller = null;
      marks?.destroy();
      marks = null;
      records.clear();
      drawn.clear();
      const w = window as unknown as Record<string, unknown>;
      delete w.__scAgent;
      delete w.__scMarks;
    },
  };
}
