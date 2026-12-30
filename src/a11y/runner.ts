import type { RunOptions } from 'axe-core';
import { runAxeOn, toReport, type A11yParameters, type A11yReport } from './axe.ts';
import { getA11yState, setA11yReport, setA11yStatus } from './store.ts';

/** story id（meta id）に一致するフレームの本文を axe にかける。 */
export function a11yRoots(storyId: string | null): Element[] {
  if (typeof document === 'undefined') return [];
  const frames = storyId
    ? [...document.querySelectorAll('.sc-frame[data-story-id]')].filter(
        (frame) => frame.getAttribute('data-story-id') === storyId,
      )
    : [...document.querySelectorAll('.sc-frame')];
  const roots = frames
    .map((frame) => frame.querySelector('.sc-frame-content'))
    .filter((element): element is Element => element !== null);
  return roots.length > 0 ? roots : [];
}

export async function runA11yForStory(
  storyId: string | null,
  parameters?: A11yParameters,
  options?: RunOptions,
): Promise<A11yReport | null> {
  const key = storyId ?? 'all';
  if (parameters?.disable) {
    setA11yStatus(key, 'disabled');
    return null;
  }
  if (parameters?.manual) {
    setA11yStatus(key, 'manual');
    return null;
  }
  const roots = a11yRoots(storyId);
  if (roots.length === 0) {
    setA11yStatus(key, 'error', 'story のフレームが見つかりません');
    return null;
  }
  // GPU モードでは描画用の DOM が content-visibility: hidden になり、axe は検査対象として
  // 扱わない（見えないまま「違反 0」を返してしまう）。可視の frame が無ければ明示する。
  const visibleRoots = roots.filter(
    (element) => (element as HTMLElement).checkVisibility?.({ visibilityProperty: true }) !== false,
  );
  if (visibleRoots.length === 0) {
    setA11yStatus(
      key,
      'error',
      'frame が content-visibility: hidden のため axe の対象外です（GPU モード）。?mode=dom で実行してください。',
    );
    return null;
  }
  setA11yStatus(key, 'running');
  try {
    const results = await runAxeOn(visibleRoots, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      ...parameters?.config,
      ...options,
    });
    const report = toReport(key, results);
    setA11yReport(key, report);
    return report;
  } catch (error) {
    setA11yStatus(key, 'error', error instanceof Error ? error.message : String(error));
    return null;
  }
}

export function getReport(storyId: string | null): A11yReport | null {
  return getA11yState().reports[storyId ?? 'all'] ?? null;
}