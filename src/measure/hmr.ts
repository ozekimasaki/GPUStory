export interface HmrEntry {
  event: string;
  at: number;
  dur?: number;
}

export function startHmrMonitor(): void {
  const w = window as unknown as Record<string, unknown>;
  const log: HmrEntry[] = [];
  w.__scHmrLog = log;
  if (import.meta.hot) {
    import.meta.hot.on('vite:beforeUpdate', () => log.push({ event: 'beforeUpdate', at: performance.now() }));
    import.meta.hot.on('vite:afterUpdate', () => log.push({ event: 'afterUpdate', at: performance.now() }));
  }
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) log.push({ event: 'longtask', at: e.startTime, dur: e.duration });
      }).observe({ entryTypes: ['longtask'] });
    } catch {
      /* longtask unsupported */
    }
  }
}