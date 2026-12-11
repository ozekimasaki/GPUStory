import { createAgentView, createMarks, toBlob } from '../canvas/adapter';
import type { GpuCanvas, Marks, Point, Rect } from '../canvas/adapter';
import { dispatch, ERROR_CODES } from '../core/index.ts';
import type { AgentCaps, EvalCaps, EvalOutcome, ExportHook } from '../core/index.ts';
import { AGENT_PROTOCOL } from '../core/protocol.ts';
import { capView, flatten } from './viewCap.ts';
import type { PluginContext } from '../plugins/types';
import type { AgentRequest, AgentResult, AgentViewPayload, MarkRecord } from '../../vite/agent';
import type { MarkInput } from '../plugins/types';
import { hasDevServer } from '../devServer';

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

/**
 * worker モードの実行本体。iframe 内で Blob Worker を作り、無限ループ中でも
 * 親ページのメインスレッドを塞がない。結果は文字列化して iframe 経由で返す。
 */
const EVAL_WORKER_SOURCE = `
var stringify = function (value) {
  var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  var text;
  try {
    text = JSON.stringify(value, function (key, x) {
      if (typeof x === 'function') return '[function ' + (x.name || 'anonymous') + ']';
      if (typeof x === 'bigint') return String(x) + 'n';
      if (x instanceof Error) return { name: x.name, message: x.message, stack: x.stack };
      if (x && typeof x === 'object' && seen) {
        if (seen.has(x)) return '[circular]';
        seen.add(x);
      }
      return x;
    });
  } catch (e) {
    text = JSON.stringify('serialize error: ' + String(e));
  }
  if (text === undefined) text = 'null';
  var MAX = 262144;
  return text.length > MAX ? text.slice(0, MAX) + '...[truncated]' : text;
};
self.onmessage = function (event) {
  var d = event.data || {};
  var started = performance.now();
  Promise.resolve()
    .then(function () {
      var AsyncFunction = (async function () {}).constructor;
      return new AsyncFunction(d.code)();
    })
    .then(
      function (value) {
        self.postMessage({ ok: true, value: stringify(value), durationMs: Math.round(performance.now() - started) });
      },
      function (err) {
        self.postMessage({ ok: false, error: String((err && err.stack) || err), durationMs: Math.round(performance.now() - started) });
      },
    );
};
`;

/**
 * eval_page の実行環境。sandbox="allow-scripts" のみの iframe（opaque origin）に置き、
 * CSP で外部通信も塞ぐ。親ウィンドウとは postMessage だけでやりとりする。
 * mode=worker では iframe の中に Blob Worker を作り、timeout 時に iframe ごと破棄して
 * メインスレッドを即座に解放する。DOM には触れない。
 */
const EVAL_SANDBOX_HTML = (nonce: string, mode: 'dom' | 'worker' = 'dom') => `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'${mode === 'worker' ? '; worker-src blob:' : ''}">
</head><body><script>
(function () {
  var NONCE = ${JSON.stringify(nonce)};
  var MODE = ${JSON.stringify(mode)};
  var WORKER_CODE = ${JSON.stringify(EVAL_WORKER_SOURCE)};
  var MAX = 262144;
  function stringify(value) {
    var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
    var text;
    try {
      text = JSON.stringify(value, function (key, x) {
        if (typeof x === 'function') return '[function ' + (x.name || 'anonymous') + ']';
        if (typeof x === 'bigint') return String(x) + 'n';
        if (x instanceof Error) return { name: x.name, message: x.message, stack: x.stack };
        if (x && typeof x === 'object' && seen) {
          if (seen.has(x)) return '[circular]';
          seen.add(x);
        }
        return x;
      });
    } catch (e) {
      text = JSON.stringify('serialize error: ' + String(e));
    }
    if (text === undefined) text = 'null';
    return text.length > MAX ? text.slice(0, MAX) + '...[truncated]' : text;
  }
  addEventListener('message', function (event) {
    var d = event.data;
    if (!d || d.nonce !== NONCE || d.type !== 'sc-eval') return;
    var started = performance.now();
    if (MODE === 'worker') {
      var url = null;
      var worker = null;
      var settle = function () {
        if (worker) { try { worker.terminate(); } catch (e) { /* already gone */ } worker = null; }
        if (url) { URL.revokeObjectURL(url); url = null; }
      };
      try {
        url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }));
        worker = new Worker(url);
      } catch (e) {
        settle();
        parent.postMessage({ type: 'sc-eval-result', nonce: NONCE, id: d.id, ok: false, error: 'worker を作成できません: ' + String(e), durationMs: Math.round(performance.now() - started) }, '*');
        return;
      }
      worker.onmessage = function (reply) {
        var r = reply.data || {};
        settle();
        parent.postMessage({ type: 'sc-eval-result', nonce: NONCE, id: d.id, ok: !!r.ok, value: r.value, error: r.error, durationMs: r.durationMs }, '*');
      };
      worker.onerror = function (err) {
        settle();
        parent.postMessage({ type: 'sc-eval-result', nonce: NONCE, id: d.id, ok: false, error: 'worker error: ' + (err && err.message ? err.message : 'unknown'), durationMs: Math.round(performance.now() - started) }, '*');
      };
      worker.postMessage({ code: d.code });
      return;
    }
    Promise.resolve()
      .then(function () {
        var AsyncFunction = (async function () {}).constructor;
        return new AsyncFunction(d.code)();
      })
      .then(
        function (value) {
          parent.postMessage({ type: 'sc-eval-result', nonce: NONCE, id: d.id, ok: true, value: stringify(value), durationMs: Math.round(performance.now() - started) }, '*');
        },
        function (err) {
          parent.postMessage({ type: 'sc-eval-result', nonce: NONCE, id: d.id, ok: false, error: String((err && err.stack) || err), durationMs: Math.round(performance.now() - started) }, '*');
        },
      );
  });
})();
<\/script></body></html>`;

const json = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

function cellRootOf(canvas: GpuCanvas, el: Element): Element | null {
  return canvas.getNodeOf(el) ?? null;
}

function cellKeyOf(root: Element): string | null {
  return root.querySelector?.('[data-sc-key]')?.getAttribute('data-sc-key') ?? null;
}

function pathFromRoot(root: Element, el: Element): number[] | null {
  if (root === el) return [];
  const path: number[] = [];
  let cur: Element | null = el;
  while (cur && cur !== root) {
    const parent: Element | null = cur.parentElement;
    if (!parent) return null;
    const index = Array.prototype.indexOf.call(parent.children, cur);
    if (index < 0) return null;
    path.unshift(index);
    cur = parent;
  }
  return cur === root ? path : null;
}

function elementAtPath(root: Element, path: readonly number[]): Element | null {
  let cur: Element | null = root;
  for (const index of path) {
    cur = cur?.children?.[index] ?? null;
    if (!cur) return null;
  }
  return cur;
}

const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

export function startAgentBridge(opts: AgentBridgeOptions): AgentBridge {
  const { canvas, bounds, nameOf, onStatus, onMarks } = opts;
  const base = opts.base ?? '';
  const clientId = crypto.randomUUID();
  const bootId = crypto.randomUUID();
  const view = createAgentView(canvas);
  let marks: Marks | null = createMarks(canvas);
  const records = new Map<string, MarkRecord>();
  const drawn = new Map<string, { remove(): void }>();
  let lastPayload: AgentViewPayload | null = null;
  let lastAt = 0;
  let timer: number | null = null;
  let poller: number | null = null;
  let heartbeat: number | null = null;
  let stopped = false;
  // 静的ビルド（dev サーバー無し）では /__storycanvas が 404 になる。
  // 印が無ければ最初から止め、あれば最初の失敗で採番とポーリングを止める。
  let offline = !hasDevServer();

  const goOffline = () => {
    if (offline) return;
    offline = true;
    if (poller !== null) clearInterval(poller);
    if (heartbeat !== null) clearInterval(heartbeat);
    if (timer !== null) clearTimeout(timer);
    poller = null;
    heartbeat = null;
    timer = null;
  };

  const sync = () => {
    onStatus?.({ ageMs: lastAt ? Date.now() - lastAt : 0, marks: records.size });
    onMarks?.([...records.values()]);
  };

  const buildPayload = (): AgentViewPayload => {
    const stats = canvas.getStats();
    const capped = capView(view.describe({ rect: bounds(), depth: 8, name: nameOf }));
    return {
      view: capped.view,
      canvas: { mode: stats.mode, nodes: stats.nodes, zoom: canvas.getCamera().zoom },
      updatedAt: Date.now(),
      truncated: capped.truncated,
      nodeCount: capped.nodeCount,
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
      if (!offline) void fetch(`${base}${BASE}/view`, json(payload)).catch(() => {});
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
    // id はページセッション内の連番。targetKey がある場合は別セルの要素を
    // 指していないことまで確認してから使う。
    if (el && (!record.targetKey || (cellRootOf(canvas, el) && cellKeyOf(cellRootOf(canvas, el)!) === record.targetKey))) {
      return el;
    }
    if (record.targetKey) {
      for (const node of canvas.getNodes()) {
        if (cellKeyOf(node) !== record.targetKey) continue;
        const byPath = record.targetPath ? elementAtPath(node, record.targetPath) : null;
        if (byPath) return byPath;
        return node;
      }
    }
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
    let targetKey: string | undefined;
    let targetPath: number[] | undefined;
    const target = input.target;
    if (target instanceof Element) {
      const rect = canvas.getElementRect(target);
      if (!rect) return null;
      const root = cellRootOf(canvas, target);
      targetKey = root ? cellKeyOf(root) ?? undefined : undefined;
      targetPath = root ? pathFromRoot(root, target) ?? undefined : undefined;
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
      targetKey,
      targetPath,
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

  const exportCaps = (): ExportHook | undefined => {
    const hook = (window as unknown as {
      __scExport?: {
        build?: (storyId: string, mode?: string) => ReturnType<ExportHook['build']>;
        formats?: () => ReturnType<ExportHook['formats']>;
        generate?: (model: Parameters<ExportHook['generate']>[0], formatId: string) => ReturnType<ExportHook['generate']>;
      };
    }).__scExport;
    if (!hook?.build || !hook.formats || !hook.generate) return undefined;
    return {
      build: hook.build,
      formats: hook.formats,
      generate: hook.generate,
      async staticSnapshot(storyId) {
        try {
          const res = await fetch(`${base}${BASE}/export/snapshot/${encodeURIComponent(storyId)}/model`);
          if (res.status !== 200) return null;
          const body = (await res.json()) as { model?: ReturnType<ExportHook['build']>; provenance?: string } | null;
          if (!body?.model) return null;
          const notes = [...(body.model.notes ?? [])];
          if (body.provenance) notes.push(body.provenance);
          return { ...body.model, mode: 'static', notes };
        } catch {
          return null;
        }
      },
      async persist(model) {
        if (model.mode !== 'live' || !model.variants.some((variant) => variant.tree)) {
          return { saved: 0, notes: [] };
        }
        const ua = navigator.userAgent.match(/(?:Edg|Chrome|Chromium|Firefox|Version)\/(\d+)/)?.[1] ?? 'unknown';
        const body = {
          schema: 1,
          storyId: model.storyId,
          capturedAt: model.capturedAt,
          sourcePath: model.source,
          environment: {
            uaMajor: ua,
            viewport: {
              width: window.innerWidth,
              height: window.innerHeight,
              dpr: window.devicePixelRatio || 1,
            },
          },
          story: {
            title: model.title,
            componentName: model.componentName,
            description: model.description,
            tags: model.tags,
            height: model.height,
            props: model.props,
            axes: model.axes,
            notes: model.notes,
            capturedAt: model.capturedAt,
            source: model.source,
          },
          variants: model.variants.map((variant, index) => ({ variantIndex: index, variant })),
        };
        try {
          const res = await fetch(`${base}${BASE}/export/snapshot`, json(body));
          const payload = (await res.json().catch(() => null)) as
            | { ok?: boolean; saved?: number; capturedAt?: string; fingerprint?: string; error?: string }
            | null;
          if (!res.ok || payload?.ok !== true) {
            return {
              saved: 0,
              notes: [`snapshot: 保存できませんでした（${payload?.error ?? `HTTP ${res.status}`}）`],
            };
          }
          return {
            saved: payload.saved ?? 0,
            notes: [
              `snapshot: ${payload.saved ?? 0} variant を保存（${payload.capturedAt ?? model.capturedAt}, ${(payload.fingerprint ?? '').slice(0, 12)}）`,
            ],
          };
        } catch (e) {
          return { saved: 0, notes: [`snapshot: 保存できませんでした（${String(e instanceof Error ? e.message : e)}）`] };
        }
      },
    };
  };

  const evalCaps = (): EvalCaps => ({
    async run(code, timeoutMs) {
      const started = performance.now();
      const mode: 'dom' | 'worker' =
        (globalThis as { __STORYCANVAS_EVAL_PAGE_MODE__?: unknown }).__STORYCANVAS_EVAL_PAGE_MODE__ === 'worker' ? 'worker' : 'dom';
      // sandbox iframe（allow-scripts のみ）で実行する。opaque origin なので親の DOM /
      // localStorage には触れず、CSP で network も塞ぐ。タイムアウト時は iframe を破棄する。
      // worker モードでは iframe 内の Blob Worker ごと破棄され、メインスレッドは塞がらない。
      const nonce =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const id = nonce;
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('title', 'storycanvas eval sandbox');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;left:-10000px;top:-10000px;width:1px;height:1px;border:0';
      iframe.srcdoc = EVAL_SANDBOX_HTML(nonce, mode);
      return new Promise<EvalOutcome>((resolve) => {
        let done = false;
        const finish = (outcome: EvalOutcome) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          window.removeEventListener('message', onMessage);
          iframe.remove();
          resolve(outcome);
        };
        const onMessage = (event: MessageEvent) => {
          const data = event.data as
            | { type?: string; nonce?: string; id?: string; ok?: boolean; value?: string; error?: string; durationMs?: number }
            | null;
          if (!data || data.nonce !== nonce || event.source !== iframe.contentWindow) return;
          if (data.type !== 'sc-eval-result' || data.id !== id) return;
          if (data.ok) {
            finish({ ok: true, value: data.value, durationMs: data.durationMs ?? Math.round(performance.now() - started) });
          } else {
            finish({
              ok: false,
              error: data.error ?? 'unknown error',
              code: ERROR_CODES.EXECUTION_FAILED,
              durationMs: data.durationMs ?? Math.round(performance.now() - started),
            });
          }
        };
        const onLoad = () => {
          iframe.contentWindow?.postMessage({ type: 'sc-eval', nonce, id, code }, '*');
        };
        const timer = window.setTimeout(() => {
          finish({
            ok: false,
            error: `timeout ${timeoutMs}ms（sandbox iframe を破棄しました）`,
            code: ERROR_CODES.TIMEOUT,
            durationMs: Math.round(performance.now() - started),
          });
        }, timeoutMs);
        window.addEventListener('message', onMessage);
        iframe.addEventListener('load', onLoad, { once: true });
        document.body.appendChild(iframe);
      });
    },
  });

  const pageCapabilities = () => ({
    clientId,
    bootId,
    protocol: AGENT_PROTOCOL,
    kinds: ['tool', 'mark:add', 'mark:remove', 'eval'],
    hasExportBuild: typeof (window as unknown as { __scExport?: { build?: unknown } }).__scExport?.build === 'function',
  });

  const publishPageCapabilities = async (): Promise<boolean> => {
    if (stopped || offline) return false;
    try {
      const r = await fetch(`${base}${BASE}/page-capabilities`, json(pageCapabilities()));
      if (!r.ok) goOffline();
      return r.ok;
    } catch {
      // 接続拒否は dev サーバーの再起動中のこともあるので、呼び出し側で再試行する。
      return false;
    }
  };

  const unpublishPageCapabilities = () => {
    if (offline) return;
    // sendBeacon は POST のみ。専用の offline 経路で clientId を照合して消す。
    const offlineUrl = `${base}${BASE}/page-capabilities/offline?clientId=${encodeURIComponent(clientId)}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(offlineUrl);
        return;
      }
      void fetch(offlineUrl, { method: 'POST', keepalive: true }).catch(() => {});
    } catch {
      // 離脱時は失敗しても TTL で回収される。
    }
  };

  const exec = async (req: AgentRequest): Promise<AgentResult> => {
    try {
      if (req.kind === 'tool') {
        const ctx = opts.ctx();
        if (!ctx) return { id: req.id, ok: false, error: 'page not ready' };
        const result = await dispatch(req.name, req.arguments ?? {}, { page: { ctx, agent: agentCaps(), export: exportCaps(), eval: evalCaps() } });
        return { id: req.id, ok: result.ok, ...(result.code ? { code: result.code } : {}), result };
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
      if (req.kind === 'eval') {
        const timeoutMs = Math.min(30000, Math.max(1000, req.timeoutMs ?? 10000));
        const result = await evalCaps().run(req.code, timeoutMs);
        return { id: req.id, ...result };
      }
      return { id: (req as { id: string }).id, ok: false, error: 'unknown request' };
    } catch (e) {
      return { id: req.id, ok: false, error: String(e) };
    }
  };

  const tick = async () => {
    if (stopped || offline) return;
    sync();
    if (document.hidden) return;
    try {
      const r = await fetch(`${base}${BASE}/requests`);
      if (!r.ok) {
        goOffline();
        return;
      }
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
    // 静的ホスティングでは page-capabilities が 404 になる。その場合は
    // marks / view / requests の呼び出しを一切始めない（404 を出し続けない）。
    let online = false;
    for (let attempt = 0; attempt < 3 && !stopped && !offline; attempt += 1) {
      online = await publishPageCapabilities();
      if (online) break;
      if (offline) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!online || stopped || offline) return;
    heartbeat = window.setInterval(() => void publishPageCapabilities(), 3000);
    window.addEventListener('pagehide', unpublishPageCapabilities);
    try {
      const r = await fetch(`${base}${BASE}/marks`);
      if (r.ok) {
        const body = (await r.json()) as { marks: MarkRecord[] };
        for (const record of body.marks ?? []) applyRecord(record);
      } else {
        goOffline();
        return;
      }
    } catch {
      // 同上
    }
    publishSoon();
  };

  void boot();
  if (!offline) poller = window.setInterval(() => void tick(), 500);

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
      if (heartbeat !== null) clearInterval(heartbeat);
      window.removeEventListener('pagehide', unpublishPageCapabilities);
      timer = null;
      poller = null;
      heartbeat = null;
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
