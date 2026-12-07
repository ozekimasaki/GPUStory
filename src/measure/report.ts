import { envInfo } from './memory';

export function publish(key: string, result: unknown): void {
  const w = window as unknown as Record<string, unknown>;
  w[key] = result;
  console.log(`[storycanvas ${key}]`, JSON.stringify(result));
  try {
    const histKey = `sc:${key}`;
    const prev = JSON.parse(localStorage.getItem(histKey) ?? '[]') as unknown[];
    prev.push({ ...(result as object), env: envInfo() });
    localStorage.setItem(histKey, JSON.stringify(prev.slice(-20)));
  } catch {
    /* storage unavailable */
  }
}