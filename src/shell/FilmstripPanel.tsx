import { useEffect, useRef, useState } from 'react';
import { Play, Square, Trash, X } from 'lucide-react';
import type { FilmstripFrame } from '../canvas/adapter';
import type { FilmstripState } from './useFilmstrip';

interface FilmstripPanelProps {
  state: FilmstripState;
  canStart: boolean;
  onStart: () => void;
  onStop: () => void;
  onClear: () => void;
  onClose: () => void;
}

function FrameCanvas({ frame, width, height }: { frame: FilmstripFrame; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = frame.image.width;
    cv.height = frame.image.height;
    cv.getContext('2d')!.putImageData(frame.image, 0, 0);
  }, [frame]);
  return <canvas ref={ref} style={{ width, maxWidth: '100%', aspectRatio: `${width} / ${height}`, objectFit: 'contain' }} className="rounded border" />;
}

export function FilmstripPanel({ state, canStart, onStart, onStop, onClear, onClose }: FilmstripPanelProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [autoplay, setAutoplay] = useState(false);

  useEffect(() => {
    if (!autoplay || state.frames.length === 0) return;
    const id = setInterval(() => setSelected((s) => ((s ?? -1) + 1) % state.frames.length), 500);
    return () => clearInterval(id);
  }, [autoplay, state.frames.length]);

  const t0 = state.frames[0]?.at ?? 0;
  const big = selected !== null ? state.frames[selected] : undefined;

  return (
    <section
      aria-label="フィルムストリップ"
      className="fixed bottom-10 left-3 z-20 w-[420px] max-w-[calc(100dvw-1.5rem)] rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-semibold">Filmstrip</h2>
        <span className="min-w-0 break-all font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{state.key ?? '未選択'}</span>
        <div className="ml-auto flex shrink-0 gap-1">
          {state.recording ? (
            <button type="button" onClick={onStop} className="sc-ctl" style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}>
              <Square size={11} aria-hidden /> 停止
            </button>
          ) : (
            <button type="button" onClick={onStart} disabled={!canStart} className="sc-ctl" style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}>
              <Play size={11} aria-hidden /> 録画
            </button>
          )}
          <button type="button" aria-label="フレームをクリア" onClick={onClear} className="sc-ctl sc-ctl-icon hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <Trash size={11} aria-hidden />
          </button>
          <button type="button" aria-label="閉じる" onClick={onClose} className="sc-ctl sc-ctl-icon hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <X size={11} aria-hidden />
          </button>
        </div>
      </div>
      {state.error && <p className="mb-1 text-[light-dark(#991b1b,#f87171)]">{state.error}</p>}
      {state.frames.length === 0 ? (
        <p className="text-[light-dark(#71717a,#a1a1aa)]">ノードを選択して録画を開始（操作の変化を自動記録）</p>
      ) : (
        <>
          <div className="flex gap-1 overflow-x-auto pb-1">
            {state.frames.map((f, i) => (
              <button key={f.at} type="button" onClick={() => setSelected(i)} className="shrink-0" aria-label={`フレーム ${i}`}>
                <FrameCanvas frame={f} width={64} height={40} />
                <span className="block text-center font-mono text-[9px] text-[light-dark(#71717a,#a1a1aa)]">
                  {Math.round(f.at - t0)}ms
                </span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <label className="flex min-h-8 items-center gap-1">
              <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
              再生
            </label>
            <span className="font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{state.frames.length} / 30 frames</span>
          </div>
          {big && (
            <div className="mt-2">
              <FrameCanvas frame={big} width={392} height={220} />
            </div>
          )}
        </>
      )}
    </section>
  );
}