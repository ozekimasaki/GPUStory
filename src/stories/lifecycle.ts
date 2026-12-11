// story のライフサイクル（loaders → beforeEach → render → play → afterEach）と、
// Interactions パネルが読む実行ログ。story ごとのセルキーで最新 run を保持する。
import type { StoryLifecycleHook, StoryLoader, StoryPlayFunction } from './types';

export type InteractionStatus = 'running' | 'done' | 'error' | 'cancelled';
export type InteractionPhase = 'loaders' | 'beforeEach' | 'render' | 'play' | 'afterEach' | 'done';

export interface InteractionStep {
  id: number;
  name: string;
  status: 'running' | 'done' | 'error';
  depth: number;
  startedAt: number;
  durationMs?: number;
  error?: string;
}

export interface InteractionRecord {
  cellKey: string;
  storyKey: string;
  storyId: string;
  variantId: string;
  name: string;
  run: number;
  phase: InteractionPhase;
  status: InteractionStatus;
  steps: readonly InteractionStep[];
  loaded: Readonly<Record<string, unknown>>;
  error?: string;
  startedAt: number;
  endedAt?: number;
}

export interface LifecycleSource {
  key: string;
  storyKey: string;
  storyId: string;
  variantId: string;
  label: string;
  loaders?: readonly StoryLoader[];
  play?: StoryPlayFunction;
  beforeEach?: readonly StoryLifecycleHook[];
  afterEach?: readonly StoryLifecycleHook[];
}

export function hasLifecycle(source: LifecycleSource): boolean {
  return (
    (source.loaders?.length ?? 0) > 0 ||
    typeof source.play === 'function' ||
    (source.beforeEach?.length ?? 0) > 0 ||
    (source.afterEach?.length ?? 0) > 0
  );
}

function cloneRecord(record: InteractionRecord): InteractionRecord {
  return { ...record, steps: [...record.steps] };
}

const records = new Map<string, InteractionRecord>();
const listeners = new Set<() => void>();
let snapshot: readonly InteractionRecord[] = Object.freeze([]);
let nextStepId = 1;

function publish(): void {
  snapshot = Object.freeze(
    [...records.values()]
      .map(cloneRecord)
      .sort((a, b) => b.startedAt - a.startedAt || a.cellKey.localeCompare(b.cellKey)),
  );
  for (const listener of [...listeners]) listener();
}

export function subscribeInteractions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInteractionEntries(): readonly InteractionRecord[] {
  return snapshot;
}

export function getInteraction(storyKey: string): readonly InteractionRecord[] {
  return snapshot.filter((entry) => entry.storyKey === storyKey);
}

export function clearInteractions(): void {
  if (records.size === 0) return;
  records.clear();
  publish();
}

export function beginInteraction(source: LifecycleSource): InteractionRecord {
  const prev = records.get(source.key);
  const record: InteractionRecord = {
    cellKey: source.key,
    storyKey: source.storyKey,
    storyId: source.storyId,
    variantId: source.variantId,
    name: source.label,
    run: (prev?.run ?? 0) + 1,
    phase: 'loaders',
    status: 'running',
    steps: [],
    loaded: {},
    startedAt: Date.now(),
  };
  records.set(source.key, record);
  publish();
  return record;
}

function update(cellKey: string, patch: Partial<InteractionRecord>): void {
  const current = records.get(cellKey);
  if (!current) return;
  records.set(cellKey, { ...current, ...patch });
  publish();
}

export function setInteractionPhase(cellKey: string, phase: InteractionPhase): void {
  update(cellKey, { phase });
}

export function setInteractionLoaded(cellKey: string, loaded: Record<string, unknown>): void {
  update(cellKey, { loaded: { ...loaded } });
}

export function completeInteraction(cellKey: string, error?: string): void {
  update(cellKey, {
    status: error ? 'error' : 'done',
    phase: 'done',
    error,
    endedAt: Date.now(),
  });
}

export function cancelInteraction(cellKey: string): void {
  const current = records.get(cellKey);
  if (!current || current.status !== 'running') return;
  update(cellKey, { status: 'cancelled', error: undefined, endedAt: Date.now() });
}

export interface StepTarget {
  cellKey: string;
  depth: number;
}

let stepTarget: StepTarget | null = null;

export function setStepTarget(target: StepTarget | null): void {
  stepTarget = target;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/** play の step。深さを保ったまま実行ログへ running → done / error を記録する。 */
export async function runStep(name: string, body: () => unknown | Promise<unknown>): Promise<unknown> {
  if (!stepTarget) return await body();
  const { cellKey, depth } = stepTarget;
  const id = nextStepId++;
  const current = records.get(cellKey);
  if (!current) return await body();
  const step: InteractionStep = { id, name, status: 'running', depth, startedAt: Date.now() };
  const steps = [...current.steps, step];
  update(cellKey, { steps });
  stepTarget = { cellKey, depth: depth + 1 };
  try {
    const result = await body();
    finishStep(cellKey, id, 'done');
    return result;
  } catch (error) {
    finishStep(cellKey, id, 'error', errorMessage(error));
    throw error;
  } finally {
    stepTarget = { cellKey, depth };
  }
}

function finishStep(cellKey: string, id: number, status: 'done' | 'error', error?: string): void {
  const current = records.get(cellKey);
  if (!current) return;
  const steps = current.steps.map((step) =>
    step.id === id ? { ...step, status, error, durationMs: Date.now() - step.startedAt } : step,
  );
  update(cellKey, { steps });
}

let playQueue: Promise<unknown> = Promise.resolve();

/** play は同時に 1 つだけ実行する。step の記録先が混ざらないようにするため。 */
export function runPlayExclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = playQueue.then(task, task);
  playQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
