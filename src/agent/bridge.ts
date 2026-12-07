import { createAgentView, createMarks, toBlob } from '../canvas/adapter';
import type { GpuCanvas, Marks, Point, Rect } from '../canvas/adapter';
import type { AgentRequest, AgentResult, AgentViewPayload, MarkRecord } from '../../vite/agent';

export interface AgentBridgeOptions {
  canvas: GpuCanvas;
  bounds: () => Rect;
  nameOf: (el: Element) => string | null;
  onStatus?: (status: { ageMs: number; marks: number }) => void;
  base?: string;
}

export interface AgentBridge {
  publishNow(): void;
  publishSoon(): void;
  lastView(): AgentViewPayload | null;
  destroy(): void;
}

const BASE = '/__storycanvas/agent';

export function startAgentBridge(opts: AgentBridgeOptions): AgentBridge {
  const { canvas, bounds, nameOf, onStatus } = opts;
  const base = opts.base ?? '';
  const view = createAgentView(canvas);
  let marks: Marks | null = createMarks(canvas);
  const marksById = new Map<string, { remove(): void }>();
  let lastPayload: AgentViewPayload | null = null;
  let lastAt = 0;
  let timer: number | null = null;
  let poller: number | null = null;
  let stopped = false;

  const report = () => onStatus?.({ ageMs: lastAt ? Date.now() - lastAt : 0, marks: marksById.size });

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
      void fetch(`${base}${BASE}/view`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {
      // describe は canvas 未 ready で throw しうる。次の publish で再試行。
    }
    report();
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

  const applyMark = (record: MarkRecord): boolean => {
    if (!marks) return false;
    marksById.get(record.id)?.remove();
    marksById.delete(record.id);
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
    marksById.set(record.id, mark);
    report();
    return true;
  };

  const removeMark = (id: string): boolean => {
    const mark = marksById.get(id);
    if (!mark) return false;
    mark.remove();
    marksById.delete(id);
    report();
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

  const exec = async (req: AgentRequest): Promise<AgentResult> => {
    try {
      if (req.kind === 'view') {
        publishNow();
        return { id: req.id, ok: true, count: lastPayload?.view.length ?? 0 };
      }
      if (req.kind === 'capture') {
        const target = req.target === 'view' ? bounds() : req.target;
        const img = await view.capture(target, { scale: req.scale ?? 1 });
        return { id: req.id, ok: true, pngBase64: await imageToPng(img), width: img.width, height: img.height };
      }
      if (req.kind === 'mark:add') {
        return { id: req.id, ok: applyMark(req.mark), count: marksById.size };
      }
      if (req.kind === 'mark:remove') {
        return { id: req.id, ok: removeMark(req.markId), count: marksById.size };
      }
      return { id: (req as { id: string }).id, ok: false, error: 'unknown request' };
    } catch (e) {
      return { id: req.id, ok: false, error: String(e) };
    }
  };

  const tick = async () => {
    if (stopped) return;
    report();
    if (document.hidden) return;
    try {
      const r = await fetch(`${base}${BASE}/requests`);
      if (!r.ok) return;
      const body = (await r.json()) as { requests: AgentRequest[] };
      for (const req of body.requests ?? []) {
        const result = await exec(req);
        await fetch(`${base}${BASE}/results/${req.id}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(result),
        }).catch(() => {});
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
        for (const record of body.marks ?? []) applyMark(record);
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
    count: () => marksById.size,
    ids: () => [...marksById.keys()],
  };

  return {
    publishNow,
    publishSoon,
    lastView: () => lastPayload,
    destroy() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      if (poller !== null) clearInterval(poller);
      timer = null;
      poller = null;
      marks?.destroy();
      marks = null;
      marksById.clear();
      const w = window as unknown as Record<string, unknown>;
      delete w.__scAgent;
      delete w.__scMarks;
    },
  };
}
