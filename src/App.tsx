import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CanvasNode, CanvasStage } from './canvas/CanvasStage';
import { EditorBridge, type EditorApi } from './canvas/EditorBridge';
import { createLodGate } from './canvas/lod';
import { syncSelectionRingZoom } from './canvas/selectionRing';
import type { PlaceholderEntry } from './canvas/lod';
import { fitBounds } from './canvas/camera';
import { diffImages, supportsGpuCanvas } from './canvas/adapter';
import type { Camera, GpuCanvas as CanvasInstance, GpuCanvasStats, Layer, Rect } from './canvas/adapter';
import {
  applyEdits,
  clearEditStore,
  EDIT_STORE_VERSION,
  loadEditStore,
  mergeEdits,
  pruneStore,
  sameRect,
  saveEditStore,
  type ElementEdit,
  type NodeEdit,
} from './canvas/edits';
import {
  loadSessionSnapshot,
  projectId,
  saveSessionSnapshot,
  SESSION_STATE_VERSION,
  viewSignature,
  type SessionSnapshot,
} from './canvas/sessionState';
import { StoryFrame } from './shell/StoryFrame';
import { Toolbar, type ModeSetting } from './shell/Toolbar';
import { ToolbarMenus } from './shell/ToolbarMenus';
import { readUiTheme, readViewport, readZoom, saveUiTheme, saveZoom, type UiTheme } from './shell/toolbarGlobals';
import { StatusBar } from './shell/StatusBar';
import { EmptyState } from './shell/EmptyState';
import { Sidebar } from './shell/Sidebar';
import { FocusBar } from './shell/FocusBar';
import { useMedia } from './shell/useMedia';
import { Shortcuts } from './shell/Shortcuts';
import { PanelDock, type AddonTab } from './shell/PanelDock';
import { ControlsPanel } from './shell/ControlsPanel';
import { ActionsPanel } from './shell/ActionsPanel';
import { InteractionsPanel } from './shell/InteractionsPanel';
import { useFilmstrip } from './shell/useFilmstrip';
import { useProgressiveMount } from './shell/useProgressiveMount';
import { storyStore } from './stories/store';
import './stories/loader';
import { makeStressStory } from './stories/stress';
import { expandStories } from './matrix/expand';
import { layoutMatrix } from './matrix/layout';
import { filterInstances } from './matrix/filter';
import type { StoryContext, StoryInstance, Theme } from './stories/types';
import { previewAnnotations } from './stories/previewConfig';
import { mergePreviewAnnotations } from './stories/previewAnnotations';
import { getProjectAnnotations, subscribeProjectAnnotations, subscribeAddons, getAddonRevision, addons as registeredAddons, setStories, getStoryContext, onStoryRender, onGetStoryContext, awaitStoryVisible, isStoryVisible } from './stories/previewApi';
import { composeStories } from './stories/portable';
import { StoryRenderReporter } from './shell/StoryRenderReporter';
import { addonPreviewAnnotations, getAddonSnapshot, isAddonTabId } from './stories/addons';
import { setManagerActions, setManagerState } from './stories/addonHooks';
import { buildStoryIndex, findIndexEntry, type StoryIndexEntry } from './stories/storyIndex';
import { configuredRefs, mainConfig } from './stories/mainConfig';
import { getStoryHrefs, loadRefIndex, type RefIndexEntry } from './stories/refs';
import { autodocsEntries, docsPath, isDocsEntry, mergeDocsEntries, mdxDocsEntries, type DocsEntry } from './docs/registry';
import { mdxDocFiles } from './docs/mdx';
import { DocsView } from './docs/DocsView';
import {
  adjacentEntry,
  indexTagList,
  loadSidebarState,
  pushRecent,
  saveSidebarState,
} from './stories/nav';
import { buildArgsParam, buildGlobalsParam, parseArgsParam, parseGlobalsParam, resolveStoryPath, storyPath } from './stories/urlState';
import { runtime } from './stories/runtime';
import { visibleControlKeys } from './stories/controls';
import { getActionLog, subscribeActions } from './stories/actions';
import { StoryRuntimeProvider } from './stories/runtimeContext';
import { StoryLifecycleCell } from './stories/StoryLifecycleCell';
import {
  clearInteractions,
  getInteractionEntries,
  hasLifecycle,
  subscribeInteractions,
} from './stories/lifecycle';
import { runBench, type BenchResult } from './measure/bench';
import { runVrt, type VrtResult } from './measure/vrt';
import {
  compareBaselines,
  deleteBaseline,
  listBaselines,
  saveBaseline,
  type BaselineCompareResult,
} from './measure/baselines';
import type { BaselineMeta } from '../vite/baselines';
import type { MarkRecord } from '../vite/agent';
import { startHmrMonitor } from './measure/hmr';
import { startAgentBridge, type AgentBridge } from './agent/bridge';
import { heapMB } from './measure/memory';
import './plugins';
import './addons';
import { listPlugins, plugins as pluginStore } from './plugins';
import type { PluginActions, PluginContext } from './plugins/types';
import { expandExtra, loadExtraSpecs, newSpecId, saveExtraSpecs, type ExtraInstanceSpec } from './ai/extra';
import { summarizeStory } from './stories/summary';
import { registerExportProvider } from './export';

const params = new URLSearchParams(location.search);
const initialN = parseInt(params.get('n') ?? '0', 10) || 0;
const initialCap = parseInt(params.get('cap') ?? '300', 10) || 300;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pathForEntry(entry: { id: string; type: 'story' | 'docs' }): string {
  return entry.type === 'docs' ? docsPath(entry) : storyPath(entry as Parameters<typeof storyPath>[0]);
}

function SyntheticPlaceholder({ title, theme }: { title: string; theme: Theme }) {
  return (
    <div className="sc-synth" data-theme={theme} aria-label={title}>
      <span className="sc-synth-title">{title}</span>
      <span className="sc-synth-bar" style={{ width: '64%' }} />
      <span className="sc-synth-bar" style={{ width: '88%' }} />
      <span className="sc-synth-bar" style={{ width: '46%' }} />
      <span className="sc-synth-bar sc-synth-ctl" style={{ width: '28%' }} />
    </div>
  );
}

const NodeView = memo(function NodeView({
  inst,
  rect,
  mutation,
  live,
  placeholder,
  refractionOff,
  zoom,
  registerNode,
}: {
  inst: StoryInstance;
  rect: Rect;
  mutation: number;
  live: boolean;
  placeholder: PlaceholderEntry | null;
  refractionOff: boolean;
  zoom: number;
  registerNode: (key: string, el: HTMLElement | null) => void;
}) {
  const theme: Theme = mutation % 2 === 1 ? (inst.theme === 'light' ? 'dark' : 'light') : inst.theme;
  const refCb = useCallback((el: HTMLElement | null) => registerNode(inst.key, el), [inst.key, registerNode]);
  const context: StoryContext = {
    ...inst.context,
    theme,
    width: inst.width,
    locale: inst.locale,
    instanceId: inst.key,
    mutation,
    globals: { ...inst.context.globals, theme, width: inst.width, locale: inst.locale },
  };
  if (!live && placeholder) {
    return (
      <CanvasNode x={rect.x} y={rect.y} width={rect.width} height={rect.height}>
        {placeholder.url ? (
          <img
            className="sc-placeholder"
            src={placeholder.url}
            alt=""
            draggable={false}
            data-sc-key={inst.key}
            ref={refCb}
            style={{ width: '100%', height: '100%', objectFit: 'fill', borderRadius: 12 }}
          />
        ) : (
          <div ref={refCb} data-sc-key={inst.key} style={{ width: '100%', height: '100%' }}>
            <SyntheticPlaceholder title={inst.label} theme={theme} />
          </div>
        )}
      </CanvasNode>
    );
  }
  return (
    <CanvasNode x={rect.x} y={rect.y} width={rect.width} height={rect.height}>
      <div
        ref={refCb}
        data-sc-key={inst.key}
        data-glisse-refraction={refractionOff ? 'off' : undefined}
        style={{ width: '100%', height: '100%' }}
      >
        <StoryFrame
          theme={theme}
          width={Math.max(0, rect.width - 32)}
          height={Math.max(0, rect.height - 40)}
          label={inst.label}
          backdrop={inst.backdrop}
          globals={inst.globals}
          zoom={zoom}
          storyId={inst.storyId}
          variantId={inst.variantId}
          storyKey={inst.storyKey}
        >
          <StoryRenderReporter context={context} />
          {hasLifecycle(inst) ? (
            <StoryLifecycleCell inst={inst} context={context} />
          ) : (
            <StoryRuntimeProvider
              value={{
                storyKey: inst.storyKey,
                args: inst.args,
                globals: context.globals ?? inst.globals,
                parameters: inst.parameters,
                context,
              }}
            >
              {inst.render(context)}
            </StoryRuntimeProvider>
          )}
        </StoryFrame>
      </div>
    </CanvasNode>
  );
});

export function App() {
  const supported = useMemo(() => supportsGpuCanvas(), []);
  const registry = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const projectAnnotations = useSyncExternalStore(
    subscribeProjectAnnotations,
    getProjectAnnotations,
    getProjectAnnotations,
  );
  const addonRevision = useSyncExternalStore(subscribeAddons, getAddonRevision, getAddonRevision);
  const addonSnapshot = useMemo(() => getAddonSnapshot(), [addonRevision]);
  const preview = useMemo(() => {
    const base = mergePreviewAnnotations(previewAnnotations, projectAnnotations);
    const withAddons = mergePreviewAnnotations(addonPreviewAnnotations(addonSnapshot), base);
    return addonSnapshot.annotationTransforms.reduce((annotations, transform) => transform(annotations), withAddons);
  }, [projectAnnotations, addonSnapshot]);
  const runtimeSnap = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  const storyIndex = useMemo(() => buildStoryIndex(registry.stories), [registry]);
  const allIndex = useMemo<(StoryIndexEntry | DocsEntry)[]>(
    () => [...storyIndex, ...mergeDocsEntries(autodocsEntries(registry.stories), mdxDocsEntries(mdxDocFiles))],
    [storyIndex, registry],
  );
  const [focus, setFocus] = useState<{ storyId: string; variantId: string } | null>(() => {
    const entry = resolveStoryPath(allIndex, params.get('path'));
    return entry ? { storyId: entry.storyId, variantId: entry.variantId } : null;
  });
  const [refEntries, setRefEntries] = useState<RefIndexEntry[]>([]);
  const [refErrors, setRefErrors] = useState<string[]>([]);
  useEffect(() => {
    if (!params.get('refs') && configuredRefs().length === 0) return;
    let cancelled = false;
    void loadRefIndex(location.search).then((result) => {
      if (cancelled) return;
      setRefEntries(result.entries);
      setRefErrors(result.errors);
      if (result.errors.length > 0) console.warn(`[storycanvas] refs failed: ${result.errors.join(' | ')}`);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [sidebarState, setSidebarState] = useState(loadSidebarState);
  const [navOpen, setNavOpen] = useState(() => params.get('nav') !== '0');
  // 狭い画面ではサイドバーを重ねて表示し、キャンバスを潰さない。
  const narrow = !useMedia('(min-width: 640px)');
  const [sidebarTag, setSidebarTag] = useState<string | null>(null);
  const [remountEpoch, setRemountEpoch] = useState(0);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<AddonTab>(() => {
    const panel = params.get('panel');
    if (panel === 'actions' || panel === 'interactions' || panel === 'controls') return panel;
    if (panel && isAddonTabId(panel)) return panel;
    return 'controls';
  });
  const [panelOpen, setPanelOpen] = useState(() => {
    const panel = params.get('panel');
    return panel === 'controls' || panel === 'actions' || panel === 'interactions' || (!!panel && isAddonTabId(panel));
  });
  const [sidebarFocusSeq, setSidebarFocusSeq] = useState(0);
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (sidebarFocusSeq > 0) sidebarSearchRef.current?.focus();
  }, [sidebarFocusSeq]);
  useEffect(() => {
    saveSidebarState(sidebarState);
  }, [sidebarState]);
  const includeAnimated = useMemo(() => params.get('animated') === '1', []);
  const [n] = useState(initialN);
  const [cap] = useState(initialCap);
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [activeTags, setActiveTags] = useState<string[]>(() => (params.get('tags') ?? '').split(',').filter(Boolean));
  const [modeSetting, setModeSetting] = useState<ModeSetting>(() => {
    const p = params.get('mode');
    return p === 'gpu' || p === 'dom' ? p : 'auto';
  });
  const effectiveMode = modeSetting === 'auto' ? (supported ? 'gpu' : 'dom') : modeSetting === 'gpu' && !supported ? 'dom' : modeSetting;

  const baseExpanded = useMemo(
    () => expandStories(registry.stories, { includeAnimated, preview, runtime: runtimeSnap }),
    [registry, includeAnimated, preview, runtimeSnap],
  );
  const [extraSpecs, setExtraSpecs] = useState<ExtraInstanceSpec[]>(loadExtraSpecs);
  const expanded = useMemo(() => {
    const base =
      n <= baseExpanded.length
        ? baseExpanded
        : expandStories([...registry.stories, makeStressStory(n - baseExpanded.length)], {
            includeAnimated,
            preview,
            runtime: runtimeSnap,
          });
    if (extraSpecs.length === 0) return base;
    return [
      ...base,
      ...expandExtra(extraSpecs, registry.stories, { includeAnimated, preview, runtime: runtimeSnap }),
    ];
  }, [registry, includeAnimated, n, baseExpanded, extraSpecs, preview, runtimeSnap]);
  useEffect(() => {
    saveExtraSpecs(extraSpecs);
  }, [extraSpecs]);
  const pathWarnRef = useRef(false);
  useEffect(() => {
    const raw = params.get('path');
    if (!raw) return;
    const entry = resolveStoryPath(allIndex, raw);
    if (!entry) {
      if (!pathWarnRef.current) {
        pathWarnRef.current = true;
        console.warn(`[storycanvas] unknown story path: ${raw}`);
      }
      return;
    }
    setFocus((prev) =>
      prev && prev.storyId === entry.storyId && prev.variantId === entry.variantId
        ? prev
        : { storyId: entry.storyId, variantId: entry.variantId },
    );
  }, [allIndex]);
  const globalsHydratedRef = useRef(false);
  const argsHydratedRef = useRef(false);
  useEffect(() => {
    if (!globalsHydratedRef.current) {
      globalsHydratedRef.current = true;
      const globals = parseGlobalsParam(params.get('globals'));
      if (globals && Object.keys(globals).length > 0) runtime.setGlobals(globals);
    }
    if (!focus || argsHydratedRef.current) return;
    argsHydratedRef.current = true;
    const args = parseArgsParam(params.get('args'));
    if (args && Object.keys(args).length > 0) {
      runtime.hydrate({ args: { [`${focus.storyId}/${focus.variantId}`]: args } });
    }
  }, [focus]);
  const focused = useMemo(
    () =>
      focus
        ? expanded.filter((i) => i.storyId === focus.storyId && i.variantId === focus.variantId)
        : expanded,
    [expanded, focus],
  );
  const focusEntry = useMemo(
    () => (focus ? findIndexEntry<StoryIndexEntry | DocsEntry>(allIndex, focus.storyId, focus.variantId) : null),
    [focus, allIndex],
  );
  const isDocsFocus = focusEntry ? isDocsEntry(focusEntry) : false;
  const focusPosition = useMemo(
    () => (focusEntry ? allIndex.findIndex((entry) => entry.id === focusEntry.id) + 1 : 0),
    [focusEntry, allIndex],
  );
  const prevEntry = useMemo(() => adjacentEntry(allIndex, focus, -1), [allIndex, focus]);
  const nextEntry = useMemo(() => adjacentEntry(allIndex, focus, 1), [allIndex, focus]);
  const indexTags = useMemo(() => indexTagList(allIndex), [allIndex]);
  const panelTarget = focusEntry ? (focused[0] ?? null) : null;
  const controlsCount = useMemo(
    () => (panelTarget ? visibleControlKeys(panelTarget.argTypes, panelTarget.args, panelTarget.globals).length : 0),
    [panelTarget],
  );
  const actionLog = useSyncExternalStore(subscribeActions, getActionLog, getActionLog);
  const actionsCount = useMemo(
    () => (panelTarget ? actionLog.filter((entry) => entry.storyKey === panelTarget.storyKey).length : 0),
    [actionLog, panelTarget],
  );
  const interactionEntries = useSyncExternalStore(subscribeInteractions, getInteractionEntries, getInteractionEntries);
  const interactionsCount = useMemo(
    () => (panelTarget ? interactionEntries.filter((entry) => entry.storyKey === panelTarget.storyKey).length : 0),
    [interactionEntries, panelTarget],
  );
  const overriddenArgs = useMemo(
    () => new Set(Object.keys(runtimeSnap.args[panelTarget?.storyKey ?? ''] ?? {})),
    [runtimeSnap, panelTarget],
  );
  const addonPanelTabs = useMemo(
    () => addonSnapshot.panels.map((panel) => ({ id: panel.tabId as AddonTab, label: panel.title })),
    [addonSnapshot],
  );
  useEffect(() => {
    setManagerState({
      storyId: focusEntry?.id ?? null,
      viewMode: isDocsFocus ? 'docs' : 'story',
      path: focusEntry ? pathForEntry(focusEntry) : null,
      panel: panelTab,
      panelOpen,
    });
  }, [focusEntry, isDocsFocus, panelTab, panelOpen]);
  useEffect(
    () =>
      setManagerActions({
        selectStory: (id) => {
          const entry = allIndex.find((candidate) => candidate.id === id);
          if (!entry) return false;
          setFocus({ storyId: entry.storyId, variantId: entry.variantId });
          return true;
        },
      }),
    [allIndex],
  );
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scAddons = {
      revision: addonSnapshot.revision,
      registered: addonSnapshot.registered,
      panels: addonSnapshot.panels.map(({ id, tabId, title }) => ({ id, tabId, title })),
      tools: addonSnapshot.tools.map(({ id, title }) => ({ id, title })),
      parameters: addonSnapshot.parameters,
      decorators: addonSnapshot.decorators.length,
      skipped: addonSnapshot.skipped,
      emit: (event: string, ...args: unknown[]) => registeredAddons.getChannel().emit(event, ...args),
      channel: registeredAddons.getChannel(),
      addons: registeredAddons,
    };
  }, [addonSnapshot]);
  useEffect(() => {
    if (!focus) return;
    const key = `${focus.storyId}/${focus.variantId}`;
    setSidebarState((prev) =>
      prev.recent[0] === key ? prev : { ...prev, recent: pushRecent(prev.recent, key) },
    );
    setCopied(false);
  }, [focus, allIndex]);
  const filtered = useMemo(() => filterInstances(focused, query, activeTags), [focused, query, activeTags]);
  const capped = useMemo(() => {
    if (effectiveMode !== 'dom') return { list: filtered, capped: false };
    const sorted = [...filtered].sort((a, b) => Number(a.tags.includes('stress')) - Number(b.tags.includes('stress')));
    return { list: sorted.slice(0, cap), capped: filtered.length > cap };
  }, [filtered, effectiveMode, cap]);
  const layout = useMemo(() => layoutMatrix(capped.list), [capped]);
  const mountCount = useProgressiveMount(layout.instances.length, `${effectiveMode}|${n}|${includeAnimated}`);
  const visibleInstances = useMemo(() => layout.instances.slice(0, mountCount), [layout, mountCount]);

  const lod = useMemo(
    () =>
      createLodGate({
        placeholderKind: params.get('lodp') === '1' ? 'snapshot' : 'synthetic',
        captureScale: parseFloat(params.get('lodr') ?? '') || 0.5,
        maxConcurrentCaptures: params.get('lodc') === '1' ? 1 : 3,
      }),
    [],
  );
  const lodSnap = useSyncExternalStore(lod.subscribe, lod.getSnapshot);
  const [lodOn, setLodOn] = useState(() => params.get('lod') === '1');
  const [refractMode] = useState<'auto' | 'on' | 'off'>(() => {
    const r = params.get('refract');
    return r === 'on' || r === 'off' ? r : 'auto';
  });
  const forceAllParam = useMemo(() => params.get('force') === '1', []);
  const nodeElsRef = useRef(new Map<string, HTMLElement>());
  const registerNode = useCallback(
    (key: string, el: HTMLElement | null) => {
      if (el) nodeElsRef.current.set(key, el);
      else nodeElsRef.current.delete(key);
      lod.registerNode(key, el);
    },
    [lod],
  );

  useEffect(() => {
    lod.setEnabled(lodOn);
    lod.setRefractMode(refractMode);
  }, [lod, lodOn, refractMode]);
  useEffect(() => {
    lod.setLayout(layout.instances);
  }, [lod, layout]);
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scLod = {
      live: lodSnap.liveKeys.size,
      placeholder: lodSnap.placeholders.size,
      capturing: lodSnap.capturing,
      refractOff: lodSnap.refractionOffKeys.size,
    };
    w.__scDiff = diffImages;
  }, [lodSnap]);
  useEffect(() => () => lod.destroy(), [lod]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const i of expanded) for (const t of i.tags) set.add(t);
    const priority = ['glisse', 'shadcn', 'stress'];
    return [...set].sort((a, b) => {
      const pa = priority.indexOf(a);
      const pb = priority.indexOf(b);
      if (pa !== -1 || pb !== -1) return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
      return a.localeCompare(b);
    });
  }, [expanded]);

  const canvasRef = useRef<CanvasInstance | null>(null);
  const selectionRingCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => selectionRingCleanupRef.current?.(), []);
  useEffect(() => {
    if (!isDocsFocus) return;
    selectionRingCleanupRef.current?.();
    selectionRingCleanupRef.current = null;
  }, [isDocsFocus]);
  const cameraRef = useRef<Camera | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const editorApiRef = useRef<EditorApi | null>(null);
  const [canvasEpoch, setCanvasEpoch] = useState(0);
  const [stats, setStats] = useState<GpuCanvasStats | null>(null);
  const [heap, setHeap] = useState<number | null>(null);
  const [fps, setFps] = useState(0);
  const fpsRef = useRef(0);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [uiTheme, setUiTheme] = useState<UiTheme>(readUiTheme);
  const effectiveUiTheme = uiTheme === 'system' ? (systemDark ? 'dark' : 'light') : uiTheme;
  const [zoom, setZoom] = useState(readZoom);
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);
  const [mutation, setMutation] = useState(0);
  const [mutationKeys, setMutationKeys] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<Layer[]>([]);
  const sessionRestoredRef = useRef(false);
  const pendingSelectionRef = useRef<string[] | null>(null);
  const [drillPath, setDrillPath] = useState<Element[]>([]);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const ctxRef = useRef<PluginContext | null>(null);
  const openPanel = useCallback((id: string) => {
    setOpenIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const closePanel = useCallback((id: string) => {
    setOpenIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);
  /** onActivate を持つプラグインは押下で実行しつつパネルを開き、持たないものは開閉だけ。 */
  const togglePanel = useCallback((id: string) => {
    const plugin = listPlugins().find((p) => p.id === id);
    const ctx = ctxRef.current;
    if (plugin?.onActivate && ctx) {
      plugin.onActivate(ctx);
      openPanel(id);
      return;
    }
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [openPanel]);
  const [editOn, setEditOn] = useState(() => params.get('edit') === '1');
  const [snapOn, setSnapOn] = useState(() => params.get('snap') !== '0');
  const initialStore = useMemo(loadEditStore, []);
  const [edits, setEdits] = useState<Record<string, ElementEdit[]>>(initialStore.content);
  const [nodeEdits, setNodeEdits] = useState<Record<string, NodeEdit>>(initialStore.nodes);
  const nodeRects = useMemo(() => {
    const out: Record<string, Rect> = {};
    for (const [key, edit] of Object.entries(nodeEdits)) out[key] = edit.rect;
    return out;
  }, [nodeEdits]);
  const [resetEpoch, setResetEpoch] = useState(0);
  const [resetArmed, setResetArmed] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const onEditCommit = useCallback((items: { key: string; edit: ElementEdit }[]) => {
    setEdits((prev) => mergeEdits(prev, items));
  }, []);
  const onNodeRects = useCallback((items: { key: string; rect: Rect }[]) => {
    if (!items.length) return;
    setNodeEdits((prev) => {
      let next = prev;
      for (const { key, rect } of items) {
        const old = next[key];
        if (old && sameRect(old.rect, rect)) continue;
        next = { ...next, [key]: { rect } };
      }
      return next;
    });
  }, []);
  const onDrill = useCallback(
    (el: Element) => {
      setDrillPath((prev) => (prev[prev.length - 1] === el ? prev : [...prev, el]));
      openPanel('inspector');
    },
    [openPanel],
  );
  const drillTo = useCallback((index: number) => {
    setDrillPath((prev) => (index < 0 ? [] : prev.slice(0, index + 1)));
  }, []);

  const keyOfNode = useCallback((el: Element): string | null => {
    const c = canvasRef.current;
    if (!c) return null;
    const node = c.getNodeOf(el) ?? (el instanceof HTMLElement ? el : null);
    return node?.querySelector?.('[data-sc-key]')?.getAttribute('data-sc-key') ?? null;
  }, []);
  const selectionKey = useMemo(() => {
    const top = selection[0]?.[0];
    return top ? keyOfNode(top) : null;
  }, [selection, keyOfNode]);

  const editScope = useMemo((): 'cell' | 'content' => {
    const top = selection[0]?.[0];
    const c = canvasRef.current;
    if (!top || !c) return 'cell';
    return c.getNodeOf(top) === top ? 'cell' : 'content';
  }, [selection, canvasEpoch]);

  const bridgeRef = useRef<AgentBridge | null>(null);
  const [agentStatus, setAgentStatus] = useState({ ageMs: 0, marks: 0 });
  const [marks, setMarks] = useState<MarkRecord[]>([]);
  const agentCtxRef = useRef<{ bounds: Rect; nameOf: (el: Element) => string | null }>({
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    nameOf: () => null,
  });
  agentCtxRef.current = {
    bounds: layout.bounds,
    nameOf: (el) => {
      // 名前はセルルートだけに付ける。子孫に同じ名前を付けると gpucanvas の
      // describe が全階層を meaningful とみなし、depth を frame 内で使い切る。
      const c = canvasRef.current;
      if (!c || c.getNodeOf(el) !== el) return null;
      const k = keyOfNode(el);
      return k ? layout.instances.find((i) => i.key === k)?.label ?? null : null;
    },
  };
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const bridge = startAgentBridge({
      canvas: c,
      bounds: () => agentCtxRef.current.bounds,
      nameOf: (el) => agentCtxRef.current.nameOf(el),
      ctx: () => ctxRef.current,
      onStatus: setAgentStatus,
      onMarks: setMarks,
    });
    bridgeRef.current = bridge;
    return () => {
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, [canvasEpoch]);
  useEffect(() => {
    bridgeRef.current?.publishSoon();
  }, [mountCount, mutation, layout, canvasEpoch]);

  const filmTarget = useMemo(() => {
    if (!selectionKey) return null;
    const inner = nodeElsRef.current.get(selectionKey);
    const c = canvasRef.current;
    if (!inner || !c) return null;
    const node = c.getNodeOf(inner);
    return node ? { key: selectionKey, nodeEl: node } : null;
  }, [selectionKey, canvasEpoch, layout]);
  const film = useFilmstrip(canvasRef.current, filmTarget);
  const filmRef = useRef(film);
  filmRef.current = film;

  const forceKeys = useMemo(() => {
    if (busy || forceAllParam) return layout.instances.map((i) => i.key);
    const ks = layout.instances.filter((i) => i.animated).map((i) => i.key);
    if (selectionKey) ks.push(selectionKey);
    if (film.key) ks.push(film.key);
    ks.push(...Object.keys(edits));
    ks.push(...Object.keys(nodeRects));
    return ks;
  }, [busy, forceAllParam, layout, selectionKey, film.key, edits, nodeRects]);
  useEffect(() => {
    lod.setForceLive(forceKeys);
  }, [lod, forceKeys]);
  useEffect(() => {
    lod.setContext({ mutation, version: registry.version });
  }, [lod, mutation, registry.version]);
  const [benchResult, setBenchResult] = useState<BenchResult | null>(null);
  const [vrtResult, setVrtResult] = useState<VrtResult | null>(null);
  const [baselines, setBaselines] = useState<BaselineMeta[]>([]);
  const [baselineResult, setBaselineResult] = useState<BaselineCompareResult | null>(null);
  const settleRef = useRef<number | null>(null);

  const refreshBaselines = useCallback(() => {
    void listBaselines()
      .then(setBaselines)
      .catch(() => setBaselines([]));
  }, []);

  useEffect(() => {
    startHmrMonitor();
  }, []);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__scLayout = layout;
  }, [layout]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scIndex = storyIndex;
    w.__scPreviewApi = { setStories, getStoryContext, onStoryRender, onGetStoryContext, awaitStoryVisible, isStoryVisible };
    w.__scStories = registry.stories;
    w.__scComposeStories = composeStories;
    w.__scRefs = refEntries;
    w.__scRefErrors = refErrors;
    w.__scGetStoryHrefs = getStoryHrefs;
    w.__scMainConfig = mainConfig;
    w.__scDocsIndex = allIndex.filter((entry) => entry.type === 'docs');
    w.__scStoryModel = registry.stories.map((story) => ({
      ...summarizeStory(story),
      args: story.args ?? {},
      argTypes: story.argTypes ?? {},
      parameters: story.parameters ?? {},
      globals: story.globals ?? {},
      decoratorCount: story.decorators?.length ?? 0,
    }));
    w.__scPreview = {
      annotations: preview,
      initialGlobals: preview.initialGlobals ?? {},
      globalTypes: preview.globalTypes ?? {},
      parameters: preview.parameters ?? {},
    };
  }, [storyIndex, allIndex, preview, registry, refEntries, refErrors]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scRuntime = {
      snapshot: runtimeSnap,
      setArgs: runtime.setArgs,
      resetArgs: runtime.resetArgs,
      setGlobals: runtime.setGlobals,
      resetGlobals: runtime.resetGlobals,
      hydrate: runtime.hydrate,
      focus,
      setFocus: (storyId: string, variantId: string) => setFocus({ storyId, variantId }),
      clearFocus: () => setFocus(null),
    };
    w.__scFocus = focus;
    w.__scStoryContext = (key: string) => expanded.find((inst) => inst.storyKey === key)?.context ?? null;
    w.__scToolbar = {
      globals: runtimeSnap.globals,
      viewport: readViewport(runtimeSnap.globals),
      uiTheme,
      effectiveUiTheme,
      zoom,
      fullscreen,
    };
  }, [runtimeSnap, focus, expanded, uiTheme, effectiveUiTheme, zoom, fullscreen]);

  useEffect(() => {
    setSelection([]);
    setDrillPath([]);
    editorApiRef.current?.clear();
  }, [editOn]);

  // 編集結果は UI 状態として持ち、マウント・テーマ変異のたびに同じ要素へ戻す。
  // 指紋が一致しない編集は誤適用になるので、その場で捨てる。
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__scEdits = edits;
    let dropped = false;
    const kept: Record<string, ElementEdit[]> = {};
    for (const [key, list] of Object.entries(edits)) {
      const inner = nodeElsRef.current.get(key);
      const content = inner?.querySelector('.sc-frame-content');
      // 未マウント（プレースホルダ・フィルタ外）は判定できないので保持する。
      if (!content) {
        kept[key] = list;
        continue;
      }
      const applied = applyEdits(content, list);
      if (applied.length !== list.length) dropped = true;
      if (applied.length) kept[key] = applied;
    }
    if (dropped) setEdits(kept);
  }, [edits, mountCount, mutation, canvasEpoch]);

  // ストーリー定義が変わったら、存在しないキーの編集を捨てる。
  useEffect(() => {
    const keys = new Set(expanded.map((i) => i.key));
    setEdits((prev) => {
      const next = pruneStore({ version: EDIT_STORE_VERSION, content: prev, nodes: {} }, keys).content;
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
    setNodeEdits((prev) => {
      const next = pruneStore({ version: EDIT_STORE_VERSION, content: {}, nodes: prev }, keys).nodes;
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [expanded]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scNodeRects = nodeRects;
    w.__scEditState = { on: editOn, snap: snapOn };
  }, [nodeRects, editOn, snapOn]);

  // セル rect と内容編集をストーリー単位（インスタンスキー）で永続化する。
  useEffect(() => {
    if (!Object.keys(edits).length && !Object.keys(nodeEdits).length) clearEditStore();
    else saveEditStore({ version: EDIT_STORE_VERSION, content: edits, nodes: nodeEdits });
  }, [edits, nodeEdits]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    const label = (el: Element) =>
      el.getAttribute('aria-label') ?? el.getAttribute('role') ?? `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className ?? '').split(' ')[0] ?? ''}`;
    w.__scInspector = {
      key: selectionKey,
      depth: selection.length > 0 || drillPath.length > 0 ? 1 + drillPath.length : 0,
      drill: drillPath.map(label),
      sel: (selection[0] ?? []).map((e) => `${e.tagName}.${String((e as HTMLElement).className ?? '').slice(0, 24)}`),
    };
    w.__scFilmstrip = {
      start: (key: string) => {
        const inner = nodeElsRef.current.get(key);
        const c = canvasRef.current;
        const node = inner && c ? c.getNodeOf(inner) : null;
        if (node) editorApiRef.current?.set([node]);
        setTimeout(() => filmRef.current.start(), 350);
      },
      stop: () => filmRef.current.stop(),
      frames: () => filmRef.current.frames.length,
    };
  }, [selectionKey, selection, drillPath]);

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', effectiveUiTheme === 'dark');
    root.style.colorScheme = effectiveUiTheme;
    saveUiTheme(uiTheme);
  }, [uiTheme, effectiveUiTheme]);

  useEffect(() => {
    saveZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const d = now - last;
      last = now;
      if (d > 0 && d < 500) {
        const inst = 1000 / d;
        fpsRef.current = fpsRef.current ? fpsRef.current * 0.9 + inst * 0.1 : inst;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const id = setInterval(() => {
      setFps(Math.round(fpsRef.current));
      setHeap(heapMB());
      if (canvasRef.current) setStats(canvasRef.current.getStats());
    }, 500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (layout.instances.length === 0 || mountCount < layout.instances.length) return;
    let cancelled = false;
    const start = performance.now();
    const poll = () => {
      const c = canvasRef.current;
      if (!c || cancelled) return;
      const s = c.getStats();
      if (s.pending === 0 && (s.needs ?? []).every((x) => x === 0)) {
        settleRef.current = Math.round(performance.now() - start);
        (window as unknown as Record<string, unknown>).__scSettleMs = settleRef.current;
        return;
      }
      setTimeout(poll, 100);
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, [mountCount, layout]);

  const handleReady = useCallback(
    (canvas: CanvasInstance) => {
      canvasRef.current = canvas;
      (window as unknown as Record<string, unknown>).__scCanvas = canvas;
      selectionRingCleanupRef.current?.();
      selectionRingCleanupRef.current = syncSelectionRingZoom(canvas);
      lod.attach(canvas);
      setCanvasEpoch((e) => e + 1);
      if (!cameraRef.current && layout.bounds.width > 0) {
        canvas.setCamera(fitBounds(layout.bounds, canvas.surface.clientWidth, canvas.surface.clientHeight));
      }
      setStats(canvas.getStats());
    },
    [layout, lod],
  );

  const fit = useCallback(() => {
    const c = canvasRef.current;
    if (c && layout.bounds.width > 0) {
      c.setCamera(fitBounds(layout.bounds, c.surface.clientWidth, c.surface.clientHeight));
    }
  }, [layout]);

  const switchMode = (next: ModeSetting) => {
    cameraRef.current = canvasRef.current?.getCamera() ?? cameraRef.current;
    setModeSetting(next);
  };

  const onBench = useCallback(async () => {
    const c = canvasRef.current;
    if (!c || busy) return;
    setBusy(true);
    const w = window as unknown as Record<string, unknown>;
    const targets = layout.instances.filter((i) => i.storyId === 'glisse/input').slice(0, 2).map((i) => i.rect);
    const result = await runBench(
      c,
      layout.bounds,
      layout.sections,
      targets.length ? targets : layout.instances.slice(0, 2).map((i) => i.rect),
      (w.__scMountMs as number) ?? null,
      settleRef.current,
    );
    setBenchResult(result);
    setBusy(false);
  }, [layout, busy]);

  const onVrt = useCallback(
    async (count = 100) => {
      const c = canvasRef.current;
      if (!c || busy) return;
      setBusy(true);
      const targetKeys = new Set(layout.instances.slice(0, count).map((inst) => inst.key));
      try {
        const result = await runVrt(
          c,
          layout.instances,
          count,
          () => {
            setMutationKeys(targetKeys);
            setMutation((m) => m + 1);
          },
          () => {
            setMutationKeys(null);
            setMutation(0);
          },
        );
        setVrtResult(result);
      } finally {
        setMutationKeys(null);
        setMutation(0);
        setBusy(false);
      }
    },
    [layout, busy],
  );

  const onSaveBaselines = useCallback(
    async (label: string) => {
      const c = canvasRef.current;
      if (!c || busy) return;
      setBusy(true);
      await sleep(500);
      try {
        for (const inst of layout.instances.slice(0, 100)) {
          const inner = nodeElsRef.current.get(inst.key);
          const node = inner ? c.getNodeOf(inner) : null;
          if (node) await saveBaseline(c, inst, node, label, mutation);
        }
        refreshBaselines();
      } finally {
        setBusy(false);
      }
    },
    [layout, busy, mutation, refreshBaselines],
  );

  const onCompareBaselines = useCallback(
    async (label: string) => {
      const c = canvasRef.current;
      if (!c || busy) return;
      setBusy(true);
      await sleep(500);
      try {
        setBaselineResult(await compareBaselines(c, layout.instances, label));
      } finally {
        setBusy(false);
      }
    },
    [layout, busy],
  );

  const onDeleteBaseline = useCallback(
    (id: string) => {
      void deleteBaseline(id).then(refreshBaselines).catch(() => {});
    },
    [refreshBaselines],
  );

  useEffect(() => {
    const url = new URL(location.href);
    const set = (k: string, v: string) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
    const pathEntry = focus ? findIndexEntry(allIndex, focus.storyId, focus.variantId) : null;
    set('path', pathEntry ? pathForEntry(pathEntry) : '');
    // Storybook と同じく、URL には既定値ではなく編集された args だけを載せる。
    const overrides = focus ? runtimeSnap.args[`${focus.storyId}/${focus.variantId}`] ?? {} : {};
    set('args', focus ? buildArgsParam(overrides) : '');
    set('globals', buildGlobalsParam(runtimeSnap.globals));
    set('q', query);
    set('tags', activeTags.join(','));
    set('mode', modeSetting === 'auto' ? '' : modeSetting);
    set('n', n ? String(n) : '');
    set('cap', cap !== 300 ? String(cap) : '');
    set('animated', includeAnimated ? '1' : '');
    set('lod', lodOn ? '' : '0');
    set('edit', editOn ? '1' : '');
    set('snap', snapOn ? '' : '0');
    set('nav', navOpen ? '' : '0');
    set('panel', panelOpen ? panelTab : '');
    history.replaceState(null, '', url);
  }, [
    query,
    activeTags,
    modeSetting,
    n,
    cap,
    includeAnimated,
    lodOn,
    editOn,
    snapOn,
    navOpen,
    panelOpen,
    panelTab,
    focus,
    allIndex,
    focused,
    runtimeSnap,
  ]);

  const onResetEdits = useCallback(() => {
    if (!resetArmed) {
      setResetArmed(true);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => setResetArmed(false), 3000);
      return;
    }
    if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    setResetArmed(false);
    setEdits({});
    setNodeEdits({});
    clearEditStore();
    setResetEpoch((e) => e + 1);
    editorApiRef.current?.clear();
    setSelection([]);
  }, [resetArmed]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const nodeRectsRef = useRef(nodeRects);
  nodeRectsRef.current = nodeRects;
  const registryRef = useRef(registry);
  registryRef.current = registry;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  // export_component / export_to_files が live DOM を読めるよう、registry とレイアウトを橋渡しする。
  useEffect(() => {
    registerExportProvider({
      stories: () => registryRef.current.stories,
      instances: () => layoutRef.current.instances,
    });
    return () => registerExportProvider(null);
  }, []);

  const getCellRect = useCallback((key: string): Rect | null => {
    const inst = layoutRef.current.instances.find((i) => i.key === key);
    return inst ? nodeRectsRef.current[key] ?? inst.rect : null;
  }, []);

  const moveCell = useCallback((key: string, rect: Rect) => {
    setNodeEdits((prev) => ({ ...prev, [key]: { rect } }));
  }, []);

  const focusCell = useCallback(
    (key: string) => {
      const c = canvasRef.current;
      const rect = getCellRect(key);
      if (!c || !rect) return;
      const w = c.surface.clientWidth;
      const h = c.surface.clientHeight;
      const zoom = Math.min(1.5, Math.max(0.2, fitBounds(rect, w, h, 96).zoom));
      c.setCamera({ zoom, x: rect.x + rect.width / 2 - w / (2 * zoom), y: rect.y + rect.height / 2 - h / (2 * zoom) });
    },
    [getCellRect],
  );

  const selectLayer = useCallback((layer: Layer) => {
    setDrillPath([]);
    editorApiRef.current?.set([layer]);
  }, []);

  const selectKeys = useCallback((keys: readonly string[]): number => {
    const els = keys
      .map((key) => nodeElsRef.current.get(key))
      .filter((el): el is HTMLElement => !!el);
    if (els.length === 0) return 0;
    setDrillPath([]);
    editorApiRef.current?.set(els);
    return els.length;
  }, []);

  const clearSelection = useCallback(() => {
    editorApiRef.current?.clear();
    setSelection([]);
    setDrillPath([]);
  }, []);

  // full reload 後の復元。同じプロジェクト・同じ story 集合のときだけ sessionStorage を使う。
  useEffect(() => {
    if (sessionRestoredRef.current) return;
    if (registry.stories.length === 0) return;
    sessionRestoredRef.current = true;
    const snap = loadSessionSnapshot(registry.stories.map((s) => s.id), viewSignature());
    if (!snap) return;
    // URL が明示しているフィルタを優先する。
    if (!params.get('q') && !params.get('tags') && !params.get('path')) {
      setQuery(snap.query);
      setActiveTags(snap.tags);
    }
    if (Object.keys(snap.nodeEdits).length > 0) {
      setNodeEdits((prev) => ({ ...snap.nodeEdits, ...prev }));
    }
    if (snap.selection.length > 0) pendingSelectionRef.current = snap.selection;
  }, [registry]);

  // 選択は DOM 要素に依存するため、該当セルがマウントされるまで選び直す。
  useEffect(() => {
    const keys = pendingSelectionRef.current;
    if (!keys) return;
    if (selectionRef.current.length > 0) {
      pendingSelectionRef.current = null;
      return;
    }
    if (selectKeys(keys) > 0) {
      pendingSelectionRef.current = null;
      return;
    }
    // フィルタ等でセル自体が存在しないなら諦める（あとからユーザー操作を上書きしない）。
    if (!keys.some((k) => layout.instances.some((i) => i.key === k))) pendingSelectionRef.current = null;
  }, [selectKeys, layout, mountCount, canvasEpoch]);

  // 選択・セル編集・フィルタを sessionStorage へ退避する（復元待ちの間は書かない）。
  useEffect(() => {
    if (!sessionRestoredRef.current || pendingSelectionRef.current) return;
    const selectionKeys = [
      ...new Set(
        selection
          .map((layer) => (layer[0] ? keyOfNode(layer[0]) : null))
          .filter((key): key is string => !!key),
      ),
    ];
    const snapshot: SessionSnapshot = {
      v: SESSION_STATE_VERSION,
      project: projectId(),
      view: viewSignature(),
      stories: registry.stories.map((s) => s.id),
      query,
      tags: activeTags,
      selection: selectionKeys,
      nodeEdits,
    };
    saveSessionSnapshot(snapshot);
  }, [registry, selection, query, activeTags, nodeEdits, keyOfNode]);

  const toggleTag = useCallback((t: string) => {
    setActiveTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }, []);

  const selectEntry = useCallback((entry: { storyId: string; variantId: string }) => {
    setFocus({ storyId: entry.storyId, variantId: entry.variantId });
  }, []);

  const navigateStory = useCallback(
    (delta: -1 | 1) => {
      const entry = adjacentEntry(allIndex, focus, delta);
      if (entry) setFocus({ storyId: entry.storyId, variantId: entry.variantId });
    },
    [allIndex, focus],
  );

  const toggleGroup = useCallback((id: string) => {
    setSidebarState((prev) => ({
      ...prev,
      collapsed: prev.collapsed.includes(id)
        ? prev.collapsed.filter((x) => x !== id)
        : [...prev.collapsed, id],
    }));
  }, []);

  const copyLink = useCallback(async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(location.href);
      ok = true;
    } catch {
      // clipboard API が使えない環境では execCommand に落とす。
      try {
        const area = document.createElement('textarea');
        area.value = location.href;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        area.remove();
      } catch {
        ok = false;
      }
    }
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
  }, []);
  useEffect(
    () => () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const remountFocused = useCallback(() => {
    setRemountEpoch((epoch) => epoch + 1);
  }, []);

  const closeSidebar = useCallback(() => setNavOpen(false), []);

  const setArgValue = useCallback(
    (key: string, value: unknown) => {
      if (!focus) return;
      runtime.setArgs(focus.storyId, focus.variantId, { [key]: value });
    },
    [focus],
  );
  const resetArgValue = useCallback(
    (key: string) => {
      if (!focus) return;
      runtime.resetArgs(focus.storyId, focus.variantId, [key]);
    },
    [focus],
  );
  const resetAllArgs = useCallback(() => {
    if (!focus) return;
    runtime.resetArgs(focus.storyId, focus.variantId);
  }, [focus]);
  const selectAddonTab = useCallback(
    (next: AddonTab) => {
      if (panelOpen && panelTab === next) {
        setPanelOpen(false);
        return;
      }
      setPanelTab(next);
      setPanelOpen(true);
    },
    [panelOpen, panelTab],
  );
  const toggleAddonPanel = useCallback(() => setPanelOpen((open) => !open), []);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scNav = {
      open: navOpen,
      focus,
      entry: focusEntry,
      position: focusPosition,
      total: allIndex.length,
      recent: sidebarState.recent,
      collapsed: sidebarState.collapsed,
      sort: sidebarState.sort,
      tag: sidebarTag,
      next: () => navigateStory(1),
      prev: () => navigateStory(-1),
      select: (storyId: string, variantId: string) => setFocus({ storyId, variantId }),
      remountEpoch,
    };
  }, [
    navOpen,
    focus,
    focusEntry,
    focusPosition,
    allIndex,
    sidebarState,
    sidebarTag,
    navigateStory,
    remountEpoch,
  ]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scPanel = {
      open: panelOpen,
      tab: panelTab,
      storyKey: panelTarget?.storyKey ?? null,
      controls: panelTarget ? visibleControlKeys(panelTarget.argTypes, panelTarget.args, panelTarget.globals) : [],
      overridden: [...overriddenArgs],
      actions: actionsCount,
      set: setArgValue,
      resetKey: resetArgValue,
      reset: resetAllArgs,
    };
  }, [panelOpen, panelTab, panelTarget, overriddenArgs, actionsCount, setArgValue, resetArgValue, resetAllArgs]);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__scInteractions = {
      entries: interactionEntries,
      clear: clearInteractions,
    };
  }, [interactionEntries]);

  const addExtraInstances = useCallback((spec: Omit<ExtraInstanceSpec, 'id' | 'createdAt'>): number => {
    const meta = registryRef.current.stories.find((s) => s.id === spec.storyId);
    const variant = meta?.variants.find((v) => v.id === spec.variantId);
    if (!meta || !variant) return 0;
    const count = Math.min(50, Math.max(1, Math.round(spec.count)));
    setExtraSpecs((prev) => [...prev, { ...spec, count, id: newSpecId(), createdAt: new Date().toISOString() }]);
    return count;
  }, []);

  const actions = useMemo<PluginActions>(
    () => ({
      fit,
      setQuery,
      toggleTag,
      setTags: setActiveTags,
      openPanel,
      closePanel,
      togglePanel,
      keyOfNode,
      selectLayer,
      selectKeys,
      clearSelection,
      drillTo,
      getCellRect,
      moveCell,
      focusCell,
      runBench: () => void onBench(),
      runVrt: (count?: number) => void onVrt(count),
      saveBaselines: (label: string) => void onSaveBaselines(label),
      compareBaselines: (label: string) => void onCompareBaselines(label),
      deleteBaseline: onDeleteBaseline,
      refreshBaselines,
      startFilm: film.start,
      stopFilm: film.stop,
      clearFilm: film.clear,
      addMark: async (input) => {
        const target = input.target === undefined ? selectionRef.current[0]?.[0] ?? null : input.target;
        return (await bridgeRef.current?.addMark({ ...input, target })) ?? null;
      },
      removeMark: async (id) => (await bridgeRef.current?.removeMark(id)) ?? false,
      setMarkResolved: async (id, resolved) => (await bridgeRef.current?.setResolved(id, resolved)) ?? false,
      addExtraInstances,
      clearExtraInstances: () => setExtraSpecs([]),
    }),
    [
      fit,
      toggleTag,
      openPanel,
      closePanel,
      togglePanel,
      keyOfNode,
      selectLayer,
      selectKeys,
      clearSelection,
      drillTo,
      getCellRect,
      moveCell,
      focusCell,
      onBench,
      onVrt,
      onSaveBaselines,
      onCompareBaselines,
      onDeleteBaseline,
      refreshBaselines,
      film.start,
      film.stop,
      film.clear,
      addExtraInstances,
    ],
  );

  const pluginList = useSyncExternalStore(pluginStore.subscribe, pluginStore.getSnapshot);
  const ctx = useMemo<PluginContext>(
    () => ({
      canvas: canvasRef.current,
      mode: effectiveMode,
      busy,
      zoom: canvasRef.current ? canvasRef.current.getCamera().zoom : 1,
      query,
      tags,
      activeTags,
      layout,
      selection,
      selectionKey,
      drillPath,
      openIds,
      bench: benchResult,
      vrt: vrtResult,
      baselines,
      baselineResult,
      film,
      canRecordFilm: !!filmTarget,
      marks,
      extraInstances: extraSpecs,
      stories: registry.stories.map(summarizeStory),
      actions,
    }),
    [
      canvasEpoch,
      effectiveMode,
      busy,
      query,
      tags,
      activeTags,
      layout,
      selection,
      selectionKey,
      drillPath,
      openIds,
      benchResult,
      vrtResult,
      baselines,
      baselineResult,
      film,
      filmTarget,
      marks,
      extraSpecs,
      registry,
      actions,
    ],
  );
  ctxRef.current = ctx;

  useEffect(() => {
    const onDrillKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editOn || shortcutsOpen || drillPath.length === 0) return;
      // エディタの選択更新で bubble listener が再束縛される前にドリルを戻す。
      e.stopImmediatePropagation();
      setDrillPath((prev) => prev.slice(0, -1));
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inInput = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || !!t?.isContentEditable;
      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        // 編集モードではエディタがスコープ解除 → 選択解除の順に扱う。
        if (editOn) return;
        if (selection.length > 0) {
          editorApiRef.current?.clear();
          setSelection([]);
          return;
        }
        if (focus) {
          setFocus(null);
          return;
        }
        setQuery('');
        setActiveTags([]);
        searchRef.current?.blur();
        return;
      }
      if (inInput) return;
      if (e.key === '/') {
        e.preventDefault();
        setNavOpen(true);
        setSidebarFocusSeq((seq) => seq + 1);
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((open) => !open);
      } else if (e.key === 'j') {
        e.preventDefault();
        navigateStory(1);
      } else if (e.key === 'k') {
        e.preventDefault();
        navigateStory(-1);
      } else if (e.key === 'a') {
        e.preventDefault();
        toggleAddonPanel();
      } else if (e.key === 'f') {
        fit();
      } else if (e.key === 'e') {
        setEditOn((v) => !v);
      } else if (e.key === 's' && editOn) {
        setSnapOn((v) => !v);
      }
    };
    window.addEventListener('keydown', onDrillKey, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onDrillKey, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [fit, selection, drillPath, editOn, focus, shortcutsOpen, navigateStory, toggleAddonPanel]);

  const autoRef = useRef(false);
  useEffect(() => {
    if (autoRef.current || mountCount === 0 || mountCount < layout.instances.length) return;
    const wantVrt = params.get('vrt');
    const wantBench = params.get('bench');
    if (!wantVrt && !wantBench) return;
    autoRef.current = true;
    const t = setTimeout(() => {
      void (async () => {
        const c = canvasRef.current;
        if (c) {
          const s0 = performance.now();
          while (performance.now() - s0 < 15000) {
            const s = c.getStats();
            if (s.pending === 0 && (s.needs ?? []).every((x) => x === 0)) break;
            await new Promise((r) => setTimeout(r, 100));
          }
        }
        if (wantBench) await onBench();
        if (wantVrt) await onVrt(parseInt(wantVrt, 10) || 100);
      })();
    }, 800);
    return () => clearTimeout(t);
  }, [mountCount, layout, onBench, onVrt]);

  const shown = Math.min(mountCount, layout.instances.length);

  return (
    <div className="h-full">
      <Toolbar
        query={query}
        onQuery={setQuery}
        tags={tags}
        activeTags={activeTags}
        onToggleTag={toggleTag}
        modeSetting={modeSetting}
        onMode={switchMode}
        onFit={fit}
        busy={busy}
        searchRef={searchRef}
        plugins={pluginList}
        openIds={openIds}
        onPlugin={togglePanel}
        lodOn={lodOn}
        onToggleLod={() => setLodOn((v) => !v)}
        editOn={editOn}
        onToggleEdit={() => setEditOn((v) => !v)}
        snapOn={snapOn}
        onToggleSnap={() => setSnapOn((v) => !v)}
        resetArmed={resetArmed}
        canReset={Object.keys(edits).length > 0 || Object.keys(nodeEdits).length > 0}
        onReset={onResetEdits}
        sidebarOpen={navOpen}
        onToggleSidebar={() => setNavOpen((open) => !open)}
        extra={
          <>
            {addonSnapshot.tools.map((tool) => (
              <Fragment key={tool.id}>{tool.render({ active: false })}</Fragment>
            ))}
          </>
        }
        view={
          <ToolbarMenus
            globalTypes={preview.globalTypes ?? {}}
            globals={runtimeSnap.globals}
            initialGlobals={preview.initialGlobals}
            parameters={preview.parameters}
            onGlobals={runtime.setGlobals}
            uiTheme={uiTheme}
            onUiTheme={setUiTheme}
            zoom={zoom}
            onZoom={setZoom}
            fullscreen={fullscreen}
            onFullscreen={toggleFullscreen}
          />
        }
      />
      {navOpen && (
        <Sidebar
          entries={allIndex}
          refEntries={refEntries}
          focus={focus}
          tags={indexTags}
          recent={sidebarState.recent}
          collapsed={sidebarState.collapsed}
          sort={sidebarState.sort}
          tag={sidebarTag}
          onSelect={selectEntry}
          onToggleGroup={toggleGroup}
          onSort={(sort) => setSidebarState((prev) => ({ ...prev, sort }))}
          onTag={setSidebarTag}
          onClearRecent={() => setSidebarState((prev) => ({ ...prev, recent: [] }))}
          onClose={closeSidebar}
          searchRef={sidebarSearchRef}
        />
      )}
      <div
        className="fixed bottom-8 top-14 flex flex-col"
        style={{ left: navOpen && !narrow ? 260 : 0, right: 0 }}
      >
        {focusEntry && (
          <FocusBar
            title={focusEntry.title}
            name={focusEntry.name}
            position={focusPosition}
            total={allIndex.length}
            canPrev={!!prevEntry}
            canNext={!!nextEntry}
            copied={copied}
            onPrev={() => navigateStory(-1)}
            onNext={() => navigateStory(1)}
            onCopy={() => void copyLink()}
            onRemount={remountFocused}
            onClose={() => setFocus(null)}
          />
        )}
        <div className="relative min-h-0 flex-1">
          {focusEntry && isDocsEntry(focusEntry) ? (
            <DocsView
              key={`${focusEntry.id}:${remountEpoch}`}
              entry={focusEntry}
              storyEntries={storyIndex}
              stories={registry.stories}
              preview={preview}
            />
          ) : (
          <CanvasStage
            key={`${effectiveMode}:${resetEpoch}`}
            mode={effectiveMode}
            initialCamera={cameraRef.current}
            background={effectiveUiTheme === 'dark' ? '#09090b' : '#f4f4f5'}
            onReady={handleReady}
          >
            <EditorBridge
              onSelection={setSelection}
              onDrill={onDrill}
              edit={editOn}
              snap={snapOn}
              bounds={layout.bounds}
              onEdits={onEditCommit}
              onNodeRects={onNodeRects}
              onApi={(api) => {
                editorApiRef.current = api;
              }}
            />
            {layout.labels.map((l) => (
              <CanvasNode key={l.key} x={l.rect.x} y={l.rect.y} width={l.rect.width} height={l.rect.height}>
                <div className="sc-section-label">{l.text}</div>
              </CanvasNode>
            ))}
            {visibleInstances.map((inst) => (
              <NodeView
                key={`${inst.key}:${remountEpoch}`}
                inst={inst}
                rect={nodeRects[inst.key] ?? inst.rect}
                mutation={mutationKeys && !mutationKeys.has(inst.key) ? 0 : mutation}
                live={lodSnap.liveKeys.has(inst.key)}
                placeholder={lodSnap.placeholders.get(inst.key) ?? null}
                refractionOff={lodSnap.refractionOffKeys.has(inst.key)}
                zoom={zoom}
                registerNode={registerNode}
              />
            ))}
          </CanvasStage>
          )}
        </div>
        {!isDocsFocus && (
        <PanelDock
          open={panelOpen}
          tab={panelTab}
          controlsCount={controlsCount}
          actionsCount={actionsCount}
          interactionsCount={interactionsCount}
          addonTabs={addonPanelTabs}
          onSelect={selectAddonTab}
          onToggle={toggleAddonPanel}
        >
          {panelTab === 'controls' ? (
            panelTarget ? (
              <ControlsPanel
                storyKey={panelTarget.storyKey}
                args={panelTarget.args}
                argTypes={panelTarget.argTypes}
                globals={panelTarget.globals}
                overridden={overriddenArgs}
                onSet={setArgValue}
                onResetKey={resetArgValue}
                onResetAll={resetAllArgs}
              />
            ) : (
              <div className="flex h-full items-center justify-center p-4">
                <p className="text-xs text-muted-foreground">サイドバーで story を選ぶと Controls を表示します。</p>
              </div>
            )
          ) : panelTab === 'actions' ? (
            <ActionsPanel storyKey={panelTarget?.storyKey ?? null} />
          ) : isAddonTabId(panelTab) ? (
            (() => {
              const panel = addonSnapshot.panels.find((candidate) => candidate.tabId === panelTab);
              if (!panel) {
                return (
                  <div className="flex h-full items-center justify-center p-4">
                    <p className="text-xs text-muted-foreground">addon パネルはまだ登録されていません。</p>
                  </div>
                );
              }
              return panel.render({
                active: panelOpen,
                key: panel.id,
                storyId: panelTarget?.storyId ?? null,
                viewMode: isDocsFocus ? 'docs' : 'story',
                parameters: panelTarget?.parameters,
              });
            })()
          ) : (
            <InteractionsPanel storyKey={panelTarget?.storyKey ?? null} />
          )}
        </PanelDock>
        )}
      </div>
      {!isDocsFocus && filtered.length === 0 && (
        <EmptyState
          {...(registry.stories.length === 0 ? { reason: 'no-stories' } : {
            reason: 'filter',
            onClear: () => {
              setQuery('');
              setActiveTags([]);
              setFocus(null);
            },
          })}
        />
      )}
      <StatusBar
        stats={stats}
        heapMB={heap}
        fps={fps}
        shown={shown}
        total={filtered.length}
        capped={capped.capped}
        cap={cap}
        liveCount={lodSnap.liveKeys.size}
        placeholderCount={lodSnap.placeholders.size}
        agentAgeMs={agentStatus.ageMs}
        agentMarks={agentStatus.marks}
        editOn={editOn}
        editScope={editScope}
        snapOn={snapOn}
      />
      {pluginList.map((plugin) =>
        plugin.render && openIds.has(plugin.id) ? <Fragment key={plugin.id}>{plugin.render(ctx)}</Fragment> : null,
      )}
      {shortcutsOpen && <Shortcuts onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}