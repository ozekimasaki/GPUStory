export function heapMB(): number | null {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return mem ? Math.round(mem.usedJSHeapSize / 1048576) : null;
}

export function envInfo() {
  return {
    ua: navigator.userAgent,
    dpr: devicePixelRatio,
    viewport: `${innerWidth}x${innerHeight}`,
    at: new Date().toISOString(),
  };
}