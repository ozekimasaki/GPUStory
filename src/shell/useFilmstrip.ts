import { useCallback, useEffect, useRef, useState } from 'react';
import type { Filmstrip, FilmstripFrame, GpuCanvas } from '../canvas/adapter';

export interface FilmstripState {
  key: string | null;
  recording: boolean;
  frames: readonly FilmstripFrame[];
  error: string | null;
}

const CAPTURE_INTERVAL_MS = 500;
const MAX_FRAMES = 30;

export function useFilmstrip(canvas: GpuCanvas | null, target: { key: string; nodeEl: HTMLElement } | null) {
  const [state, setState] = useState<FilmstripState>({ key: null, recording: false, frames: [], error: null });
  const stripRef = useRef<Filmstrip | null>(null);

  const stop = useCallback(() => {
    stripRef.current?.stop();
    stripRef.current = null;
    setState((s) => ({ ...s, recording: false }));
  }, []);

  // gpucanvas recordFilmstrip settles on MutationObserver silence, which never
  // comes while glisse animates attributes continuously; capture on a fixed
  // interval instead so frames are deterministic.
  const start = useCallback(() => {
    if (!canvas || !target) return;
    stripRef.current?.stop();
    setState({ key: target.key, recording: true, frames: [], error: null });
    const frames: FilmstripFrame[] = [];
    let stopped = false;
    let inFlight = false;
    const id = window.setInterval(() => {
      if (stopped || inFlight || frames.length >= MAX_FRAMES) return;
      inFlight = true;
      canvas
        .snapshot(target.nodeEl, { scale: 0.25 })
        .then((image) => {
          if (stopped) return;
          const frame: FilmstripFrame = { at: performance.now(), image };
          frames.push(frame);
          if (frames.length > MAX_FRAMES) frames.shift();
          setState((s) => ({ ...s, frames: [...frames] }));
        })
        .catch((e) => {
          if (!stopped) setState((s) => ({ ...s, error: String(e) }));
        })
        .finally(() => {
          inFlight = false;
        });
    }, CAPTURE_INTERVAL_MS);
    stripRef.current = {
      frames,
      stop() {
        stopped = true;
        window.clearInterval(id);
      },
    };
  }, [canvas, target]);

  const clear = useCallback(() => {
    stripRef.current?.stop();
    stripRef.current = null;
    setState({ key: null, recording: false, frames: [], error: null });
  }, []);

  useEffect(() => () => stripRef.current?.stop(), []);
  useEffect(() => {
    if (state.recording && target?.key !== state.key) stop();
  }, [target, state.key, state.recording, stop]);

  return { ...state, start, stop, clear };
}
