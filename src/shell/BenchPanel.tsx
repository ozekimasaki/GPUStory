import { Copy, X } from 'lucide-react';
import type { BenchResult } from '../measure/bench';

interface BenchPanelProps {
  result: BenchResult;
  onClose: () => void;
}

const row = (k: string, v: string | number) => (
  <div className="flex justify-between gap-2">
    <span className="text-[light-dark(#71717a,#a1a1aa)]">{k}</span>
    <span className="font-medium">{v}</span>
  </div>
);

export function BenchPanel({ result, onClose }: BenchPanelProps) {
  const kpi = result.avgFps >= 60;
  return (
    <section
      aria-label="ベンチマーク結果"
      className="fixed bottom-10 right-3 z-20 w-72 rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-semibold">Bench</h2>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="JSON をコピー"
            onClick={() => navigator.clipboard.writeText(JSON.stringify(result, null, 2))}
            className="sc-ctl sc-ctl-icon hover:bg-[light-dark(#f4f4f5,#27272a)]"
          >
            <Copy size={12} aria-hidden />
          </button>
          <button type="button" aria-label="閉じる" onClick={onClose} className="sc-ctl sc-ctl-icon hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <X size={12} aria-hidden />
          </button>
        </div>
      </div>
      <div className="grid gap-1 font-mono">
        {row('mode', result.mode)}
        {row('nodes', result.nodes)}
        {row('avgFps', result.avgFps)}
        {row('p50 / p95 ms', `${result.p50Ms} / ${result.p95Ms}`)}
        {row('jank >20ms', `${result.jankPercent}%`)}
        {row('mount / settle ms', `${result.mountMs ?? '—'} / ${result.settleMs ?? '—'}`)}
        {row('heap MB', `${result.heapBeforeMB ?? '—'} → ${result.heapAfterMB ?? '—'}`)}
        {row('atlas layers', result.atlasLayersUsed)}
      </div>
      <p className={`mt-2 font-medium ${kpi ? 'text-[light-dark(#166534,#4ade80)]' : 'text-[light-dark(#991b1b,#f87171)]'}`}>
        KPI 60fps: {kpi ? '合格' : '未達'}（avg {result.avgFps}）
      </p>
    </section>
  );
}