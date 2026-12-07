import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export function useProgressiveMount(total: number, datasetKey: string): number {
  const [count, setCount] = useState(0);
  const mountedRef = useRef(0);
  const totalRef = useRef(total);
  const prevKeyRef = useRef(datasetKey);
  totalRef.current = total;

  useEffect(() => {
    if (prevKeyRef.current !== datasetKey) {
      prevKeyRef.current = datasetKey;
      mountedRef.current = 0;
    }
    if (total <= mountedRef.current) {
      setCount(total);
      return;
    }
    let raf = 0;
    let step = 8;
    let lastInput = 0;
    const onInput = () => {
      lastInput = performance.now();
    };
    window.addEventListener('pointerdown', onInput);
    window.addEventListener('keydown', onInput);
    window.addEventListener('wheel', onInput);
    const start = performance.now();
    const tick = () => {
      try {
        const budget = performance.now() - lastInput < 1000 ? 6 : 50;
        const frameStart = performance.now();
        const target = totalRef.current;
        while (mountedRef.current < target && performance.now() - frameStart < budget) {
          mountedRef.current = Math.min(target, mountedRef.current + step);
          flushSync(() => setCount(mountedRef.current));
        }
        const elapsed = performance.now() - frameStart;
        step = elapsed > budget ? Math.max(1, step >> 1) : Math.min(64, step * 2);
        (window as unknown as Record<string, unknown>).__scMountDebug = {
          mounted: mountedRef.current,
          target,
          step,
          elapsed: Math.round(elapsed),
        };
        if (mountedRef.current >= target) {
          const w = window as unknown as Record<string, unknown>;
          w.__scMountMs = Math.round(performance.now() - start);
          return;
        }
        raf = requestAnimationFrame(tick);
      } catch (e) {
        (window as unknown as Record<string, unknown>).__scMountError = String(e);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener('keydown', onInput);
      window.removeEventListener('wheel', onInput);
    };
  }, [total, datasetKey]);

  return count;
}