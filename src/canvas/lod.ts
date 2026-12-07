import { toBlob } from './adapter';
import type { GpuCanvas, Rect } from './adapter';
import type { StoryInstance, Theme } from '../stories/types';

export type PlaceholderKind = 'snapshot' | 'synthetic';

export interface LodOptions {
  enterPx: number;
  exitPx: number;
  throttleMs: number;
  captureScale: number;
  refractOffPx: number;
  maxConcurrentCaptures: number;
  cacheLimit: number;
  snapshotTimeoutMs: number;
  placeholderKind: PlaceholderKind;
}

export interface PlaceholderEntry {
  url: string | null;
  theme: Theme;
  mutation: number;
  version: number;
  pxWidth: number;
  pxHeight: number;
}

export interface LodSnapshot {
  liveKeys: ReadonlySet<string>;
  placeholders: ReadonlyMap<string, PlaceholderEntry>;
  refractionOffKeys: ReadonlySet<string>;
  capturing: number;
}

export type RefractMode = 'auto' | 'on' | 'off';

export interface LodGate {
  attach(canvas: GpuCanvas): void;
  detach(): void;
  setEnabled(on: boolean): void;
  setRefractMode(mode: RefractMode): void;
  setLayout(instances: readonly StoryInstance[]): void;
  setContext(ctx: { mutation: number; version: number }): void;
  setForceLive(keys: Iterable<string>): void;
  registerNode(key: string, innerEl: HTMLElement | null): void;
  invalidate(key?: string): void;
  subscribe(fn: () => void): () => void;
  getSnapshot(): LodSnapshot;
  destroy(): void;
}

const DEFAULTS: LodOptions = {
  enterPx: 140,
  exitPx: 100,
  throttleMs: 150,
  captureScale: 0.5,
  refractOffPx: 60,
  maxConcurrentCaptures: 3,
  cacheLimit: 2000,
  // 上流 canvas.snapshot は大規模時に解決しないことがある（capture ストーム）。
  // タイムアウトで打ち切り、live に戻して再試行の暴走を防ぐ。
  snapshotTimeoutMs: 3000,
  // 既定は snapshot を取得しない合成プレースホルダ（glisse JS を完全 unmount）。
  placeholderKind: 'synthetic',
};

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  if (a.size !== b.size) return false;
  for (const k of a) if (!b.has(k)) return false;
  return true;
};

export function createLodGate(opts: Partial<LodOptions> = {}): LodGate {
  const o = { ...DEFAULTS, ...opts };
  let canvas: GpuCanvas | null = null;
  let unsubCam: (() => void) | null = null;
  let instances: readonly StoryInstance[] = [];
  let byKey = new Map<string, StoryInstance>();
  const innerEls = new Map<string, HTMLElement>();
  let ctx = { mutation: 0, version: 0 };
  let forceLive = new Set<string>();
  let enabled = true;
  let refractMode: RefractMode = 'auto';
  const cache = new Map<string, PlaceholderEntry>();
  const state = new Map<string, 'live' | 'capturing' | 'placeholder'>();
  const capturingKeys = new Set<string>();
  const queue: string[] = [];
  let running = 0;
  let liveKeys = new Set<string>();
  let refractOffKeys = new Set<string>();
  let snap: LodSnapshot = { liveKeys, placeholders: cache, refractionOffKeys: refractOffKeys, capturing: 0 };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  const emit = () => {
    snap = {
      liveKeys: new Set(liveKeys),
      placeholders: new Map(cache),
      refractionOffKeys: new Set(refractOffKeys),
      capturing: capturingKeys.size,
    };
    (window as unknown as Record<string, unknown>).__scLodDebug = {
      queue: queue.length,
      running,
      cache: cache.size,
      kind: o.placeholderKind,
    };
    for (const fn of listeners) fn();
  };

  const effectiveTheme = (inst: StoryInstance): Theme =>
    ctx.mutation % 2 === 1 ? (inst.theme === 'light' ? 'dark' : 'light') : inst.theme;

  const cacheValid = (key: string, inst: StoryInstance) => {
    const e = cache.get(key);
    return !!e && e.theme === effectiveTheme(inst) && e.mutation === ctx.mutation && e.version === ctx.version;
  };

  const dropCache = (key: string) => {
    const e = cache.get(key);
    if (e?.url) URL.revokeObjectURL(e.url);
    cache.delete(key);
  };

  const evict = () => {
    while (cache.size > o.cacheLimit) {
      const oldest = cache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      dropCache(oldest);
      if (state.get(oldest) === 'placeholder') state.set(oldest, 'live');
    }
  };

  const recordError = (e: unknown) => {
    const w = window as unknown as Record<string, unknown>;
    const errs = (w.__scLodErrors as string[] | undefined) ?? [];
    errs.push(String(e));
    w.__scLodErrors = errs.slice(-20);
  };

  const capture = async (key: string) => {
    const startMutation = ctx.mutation;
    const startVersion = ctx.version;
    const inst = byKey.get(key);
    const inner = innerEls.get(key);
    const node = canvas && inner ? canvas.getNodeOf(inner) : null;
    if (!canvas || !inst || !node) {
      state.set(key, 'live');
      capturingKeys.delete(key);
      evaluate();
      return;
    }
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const img = await Promise.race([
        canvas.snapshot(node, { scale: o.captureScale }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('snapshot timeout')), o.snapshotTimeoutMs);
        }),
      ]);
      if (timeoutId !== null) clearTimeout(timeoutId);
      const blob = await toBlob(img);
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.src = url;
      await im.decode();
      const stale = destroyed || ctx.mutation !== startMutation || ctx.version !== startVersion;
      if (stale || state.get(key) !== 'capturing') {
        URL.revokeObjectURL(url);
        if (!destroyed) state.set(key, 'live');
      } else {
        dropCache(key);
        cache.set(key, {
          url,
          theme: effectiveTheme(inst),
          mutation: ctx.mutation,
          version: ctx.version,
          pxWidth: img.width,
          pxHeight: img.height,
        });
        evict();
        state.set(key, 'placeholder');
      }
    } catch (e) {
      if (timeoutId !== null) clearTimeout(timeoutId);
      recordError(e);
      state.set(key, 'live');
    }
    capturingKeys.delete(key);
    evaluate();
  };

  const pump = () => {
    while (running < o.maxConcurrentCaptures && queue.length > 0) {
      const key = queue.shift()!;
      if (state.get(key) !== 'capturing') continue;
      running++;
      void capture(key).finally(() => {
        running--;
        pump();
      });
    }
  };

  const evaluate = () => {
    if (!canvas || destroyed) return;
    const cam = canvas.getCamera();
    const zoom = cam.zoom;
    const vw = canvas.surface.clientWidth;
    const vh = canvas.surface.clientHeight;
    const view: Rect = { x: cam.x, y: cam.y, width: vw / zoom, height: vh / zoom };
    const nextLive = new Set<string>();
    const nextOff = new Set<string>();

    for (const inst of instances) {
      const key = inst.key;
      const forced = forceLive.has(key);
      const screenH = inst.rect.height * zoom;
      const inView = intersects(inst.rect, view);
      const prev = state.get(key) ?? 'live';

      let live: boolean;
      if (!enabled || forced || prev === 'capturing') live = true;
      else if (screenH > o.enterPx) live = true;
      else if (screenH < o.exitPx) live = false;
      else live = prev !== 'placeholder';

      if (!live) {
        if (cacheValid(key, inst)) {
          state.set(key, 'placeholder');
        } else if (o.placeholderKind === 'synthetic') {
          // snapshot を撮らずに即 placeholder 化（glisse の rAF/observer を unmount）。
          dropCache(key);
          cache.set(key, {
            url: null,
            theme: effectiveTheme(inst),
            mutation: ctx.mutation,
            version: ctx.version,
            pxWidth: inst.rect.width,
            pxHeight: inst.rect.height,
          });
          evict();
          state.set(key, 'placeholder');
        } else if (inView && innerEls.has(key) && !capturingKeys.has(key)) {
          // snapshot モードでも viewport 外はキャプチャしない（ストーム源）。
          live = true;
          state.set(key, 'capturing');
          capturingKeys.add(key);
          queue.push(key);
        } else {
          live = true;
          state.set(key, 'live');
        }
      }
      if (live) {
        if (prev !== 'capturing' || forced || !enabled) state.set(key, 'live');
        nextLive.add(key);
      }

      const off =
        !forced &&
        !capturingKeys.has(key) &&
        (refractMode === 'off' || (refractMode === 'auto' && (!inView || screenH < o.refractOffPx)));
      if (off) nextOff.add(key);
    }

    const changed = !sameSet(liveKeys, nextLive) || !sameSet(refractOffKeys, nextOff);
    liveKeys = nextLive;
    refractOffKeys = nextOff;
    pump();
    if (changed || capturingKeys.size !== snap.capturing) emit();
  };

  const schedule = () => {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      evaluate();
    }, o.throttleMs);
  };

  return {
    attach(c: GpuCanvas) {
      this.detach();
      canvas = c;
      unsubCam = c.addCameraListener(schedule);
      evaluate();
    },
    detach() {
      unsubCam?.();
      unsubCam = null;
      canvas = null;
      for (const key of [...cache.keys()]) dropCache(key);
      state.clear();
      capturingKeys.clear();
      queue.length = 0;
      liveKeys = new Set();
      refractOffKeys = new Set();
      emit();
    },
    setEnabled(on: boolean) {
      enabled = on;
      evaluate();
    },
    setRefractMode(mode: RefractMode) {
      refractMode = mode;
      evaluate();
    },
    setLayout(list: readonly StoryInstance[]) {
      instances = list;
      byKey = new Map(list.map((i) => [i.key, i]));
      for (const key of [...state.keys()]) if (!byKey.has(key)) state.delete(key);
      evaluate();
    },
    setContext(next: { mutation: number; version: number }) {
      if (next.mutation === ctx.mutation && next.version === ctx.version) return;
      ctx = next;
      for (const key of [...cache.keys()]) dropCache(key);
      for (const [key, s] of [...state.entries()]) if (s === 'placeholder') state.set(key, 'live');
      evaluate();
    },
    setForceLive(keys: Iterable<string>) {
      forceLive = new Set(keys);
      evaluate();
    },
    registerNode(key: string, innerEl: HTMLElement | null) {
      if (innerEl) innerEls.set(key, innerEl);
      else innerEls.delete(key);
      schedule();
    },
    invalidate(key?: string) {
      if (key === undefined) {
        for (const k of [...cache.keys()]) dropCache(k);
        for (const [k, s] of [...state.entries()]) if (s === 'placeholder') state.set(k, 'live');
      } else {
        dropCache(key);
        if (state.get(key) === 'placeholder') state.set(key, 'live');
      }
      evaluate();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getSnapshot(): LodSnapshot {
      return snap;
    },
    destroy() {
      destroyed = true;
      this.detach();
      if (timer !== null) clearTimeout(timer);
      listeners.clear();
    },
  };
}
