import { addons, types } from '../stories/addonStore.ts';

// Storybook addon-highlight と同じチャネルイベント名。
export const HIGHLIGHT = 'storybook/highlight/add';
export const REMOVE_HIGHLIGHT = 'storybook/highlight/remove';
export const RESET_HIGHLIGHT = 'storybook/highlight/reset';

const STYLE_ID = 'storybook-addon-highlight-style';
const HIGHLIGHT_CLASS = 'storybook-highlight';

let highlighted: Element[] = [];
let installed = false;

function ensureStyle(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `.${HIGHLIGHT_CLASS} { outline: 2px solid #ff4785 !important; outline-offset: 2px !important; }`;
  document.head.appendChild(style);
}

export type HighlightTarget = string | Element;

/** addon-highlight の selectors / elements 形式を共通の対象リストへ落とす。 */
export function normalizeHighlightTargets(payload: unknown): HighlightTarget[] {
  if (typeof payload === 'string') return [payload];
  if (typeof Element !== 'undefined' && payload instanceof Element) return [payload];
  if (Array.isArray(payload)) {
    return payload.filter(
      (item): item is HighlightTarget => typeof item === 'string' || (typeof Element !== 'undefined' && item instanceof Element),
    );
  }
  if (payload && typeof payload === 'object') {
    const record = payload as { elements?: unknown; selectors?: unknown };
    const source = record.selectors ?? record.elements;
    if (source !== undefined) return normalizeHighlightTargets(source);
  }
  return [];
}

function clearHighlight(): void {
  for (const element of highlighted) element.classList.remove(HIGHLIGHT_CLASS);
  highlighted = [];
}

function elementsOf(targets: readonly HighlightTarget[]): Element[] {
  const found: Element[] = [];
  for (const target of targets) {
    if (typeof target === 'string') {
      for (const element of document.querySelectorAll(target)) found.push(element);
    } else {
      found.push(target);
    }
  }
  return [...new Set(found)];
}

export function applyHighlight(payload: unknown): number {
  clearHighlight();
  const found = elementsOf(normalizeHighlightTargets(payload));
  for (const element of found) element.classList.add(HIGHLIGHT_CLASS);
  highlighted = found;
  return found.length;
}

export function removeHighlight(payload: unknown): number {
  const targets = elementsOf(normalizeHighlightTargets(payload));
  const remaining: Element[] = [];
  for (const element of highlighted) {
    if (targets.includes(element)) element.classList.remove(HIGHLIGHT_CLASS);
    else remaining.push(element);
  }
  highlighted = remaining;
  return remaining.length;
}

export function resetHighlight(): void {
  clearHighlight();
}

export function highlightedCount(): number {
  return highlighted.length;
}

/**
 * Highlight を addon API 上に載せる。Storybook の addon-highlight と同じく
 * channel の HIGHLIGHT / REMOVE_HIGHLIGHT / RESET_HIGHLIGHT を購読する。
 */
export function installHighlightAddon(): () => void {
  if (installed || typeof document === 'undefined') return () => {};
  installed = true;
  ensureStyle();
  const channel = addons.getChannel();
  const subscriptions = [
    channel.on(HIGHLIGHT, (payload) => applyHighlight(payload)),
    channel.on(REMOVE_HIGHLIGHT, (payload) => removeHighlight(payload)),
    channel.on(RESET_HIGHLIGHT, () => resetHighlight()),
  ];
  addons.register('storybook/highlight', (api) => {
    api.add('storybook/highlight', { title: 'Highlight', type: types.PREVIEW });
  });
  (window as unknown as Record<string, unknown>).__scHighlight = {
    show: (payload: unknown) => applyHighlight(payload),
    hide: (payload: unknown) => removeHighlight(payload),
    reset: () => resetHighlight(),
    count: () => highlightedCount(),
  };
  return () => {
    for (const off of subscriptions) off();
    resetHighlight();
    installed = false;
  };
}
