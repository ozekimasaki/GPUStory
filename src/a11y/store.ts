import type { A11yReport } from './axe.ts';

export type A11yStatus = 'idle' | 'running' | 'done' | 'error' | 'disabled' | 'manual';

export interface A11yState {
  reports: Record<string, A11yReport>;
  statuses: Record<string, A11yStatus>;
  errors: Record<string, string | null>;
}

let state: A11yState = { reports: {}, statuses: {}, errors: {} };
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

export function subscribeA11y(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getA11yState(): A11yState {
  return state;
}

export function setA11yStatus(storyId: string, status: A11yStatus, error: string | null = null): void {
  state = {
    ...state,
    statuses: { ...state.statuses, [storyId]: status },
    errors: { ...state.errors, [storyId]: error },
  };
  notify();
}

export function setA11yReport(storyId: string, report: A11yReport): void {
  state = {
    reports: { ...state.reports, [storyId]: report },
    statuses: { ...state.statuses, [storyId]: 'done' },
    errors: { ...state.errors, [storyId]: null },
  };
  notify();
}

export function clearA11y(storyId?: string): void {
  if (!storyId) {
    state = { reports: {}, statuses: {}, errors: {} };
  } else {
    const reports = { ...state.reports };
    const statuses = { ...state.statuses };
    const errors = { ...state.errors };
    delete reports[storyId];
    delete statuses[storyId];
    delete errors[storyId];
    state = { reports, statuses, errors };
  }
  notify();
}