import { useState } from 'react';
import { Copy, RefreshCw, Trash, X } from 'lucide-react';
import type { BaselineMeta } from '../../vite/baselines';
import type { BaselineCompareResult, BaselineDiffEntry } from '../measure/baselines';
import type { VrtResult, VrtSample } from '../measure/vrt';

interface VrtPanelProps {
  result: VrtResult | null;
  baselineResult: BaselineCompareResult | null;
  baselines: BaselineMeta[];
  busy: boolean;
  onSaveBaselines: (label: string) => void;
  onCompare: (label: string) => void;
  onDeleteBaseline: (id: string) => void;
  onRefreshBaselines: () => void;
  onClose: () => void;
}

function DiffTriple({ entry }: { entry: { beforeUrl: string; afterUrl: string; diffUrl: string; bounds: { x: number; y: number; width: number; height: number } | null } }) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  if (!entry.diffUrl) return null;
  return (
    <div className="flex gap-1">
      {entry.beforeUrl && <img src={entry.beforeUrl} alt="before" className="w-24 rounded border" style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }} />}
      {entry.afterUrl && <img src={entry.afterUrl} alt="after" className="w-24 rounded border" style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }} />}
      <span className="relative w-24">
        <img
          src={entry.diffUrl}
          alt="diff"
          className="w-24 rounded border"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        />
        {entry.bounds && dims && (
          <span
            className="pointer-events-none absolute border border-[#e11d48]"
            style={{
              left: `${(entry.bounds.x / dims.w) * 100}%`,
              top: `${(entry.bounds.y / dims.h) * 100}%`,
              width: `${(entry.bounds.width / dims.w) * 100}%`,
              height: `${(entry.bounds.height / dims.h) * 100}%`,
            }}
          />
        )}
      </span>
    </div>
  );
}

const row = (k: string, v: string | number) => (
  <div className="flex justify-between gap-2">
    <span className="text-[light-dark(#71717a,#a1a1aa)]">{k}</span>
    <span className="font-medium">{v}</span>
  </div>
);

export function VrtPanel({
  result,
  baselineResult,
  baselines,
  busy,
  onSaveBaselines,
  onCompare,
  onDeleteBaseline,
  onRefreshBaselines,
  onClose,
}: VrtPanelProps) {
  const [label, setLabel] = useState('main');
  const kpi = result ? result.totalMs < 10000 : null;
  const labels = [...new Set(baselines.map((b) => b.label))];

  return (
    <section
      aria-label="ビジュアル差分結果"
      className="fixed bottom-10 right-3 z-20 max-h-[70vh] w-96 overflow-y-auto rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-semibold">VRT</h2>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="JSON をコピー"
            onClick={() => navigator.clipboard.writeText(JSON.stringify({ result, baselineResult }, null, 2))}
            className="rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
          >
            <Copy size={12} aria-hidden />
          </button>
          <button type="button" aria-label="閉じる" onClick={onClose} className="rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <X size={12} aria-hidden />
          </button>
        </div>
      </div>

      {result && (
        <>
          <div className="grid gap-1 font-mono">
            {row('mode', result.mode)}
            {row('count', result.count)}
            {row('total ms', result.totalMs)}
            {row('baseline / after ms', `${result.baselineMs} / ${result.afterMs}`)}
            {row('settle / diff ms', `${result.settleMs} / ${result.diffMs}`)}
            {row('changed', `${result.changedCount} / ${result.count}`)}
          </div>
          <p className={`mt-1 font-medium ${kpi ? 'text-[light-dark(#166534,#4ade80)]' : 'text-[light-dark(#991b1b,#f87171)]'}`}>
            KPI 10秒: {kpi ? '合格' : '未達'}（{result.totalMs}ms）
          </p>
          {result.mode === 'dom' && <p className="mt-1 text-[10px] text-[light-dark(#92400e,#fbbf24)]">DOM snapshot は snapdom 経由の参考値</p>}
          <div className="mt-2 grid gap-2">
            {result.samples.slice(0, 4).map((s: VrtSample) => (
              <div key={s.key}>
                <p className="mb-0.5 truncate font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{s.key}</p>
                <DiffTriple entry={s} />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mt-3 border-t pt-2" style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}>
        <div className="flex items-center gap-1">
          <h3 className="text-xs font-semibold">ベースライン</h3>
          <button type="button" aria-label="一覧を更新" onClick={onRefreshBaselines} className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]">
            <RefreshCw size={11} aria-hidden />
          </button>
        </div>
        <div className="mt-1 flex gap-1">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            aria-label="ベースラインラベル"
            className="h-6 w-24 rounded border bg-transparent px-1.5 font-mono text-[11px] outline-none"
            style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          />
          <button
            type="button"
            disabled={busy || !label}
            onClick={() => onSaveBaselines(label)}
            className="h-6 rounded border px-2 font-medium disabled:opacity-40"
            style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          >
            表示中を保存
          </button>
          <button
            type="button"
            disabled={busy || !labels.includes(label)}
            onClick={() => onCompare(label)}
            className="h-6 rounded border px-2 font-medium disabled:opacity-40"
            style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          >
            比較
          </button>
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {labels.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLabel(l)}
              className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] ${l === label ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]' : ''}`}
              style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
            >
              {l} ({baselines.filter((b) => b.label === l).length})
            </button>
          ))}
          {labels.length === 0 && <span className="text-[10px] text-[light-dark(#71717a,#a1a1aa)]">保存済みベースラインなし</span>}
        </div>
        {baselineResult && (
          <>
            <div className="mt-2 grid gap-1 font-mono">
              {row('label', baselineResult.label)}
              {row('count / changed', `${baselineResult.count} / ${baselineResult.changedCount}`)}
              {row('total ms', baselineResult.totalMs)}
            </div>
            <div className="mt-2 grid gap-2">
              {baselineResult.entries.filter((e: BaselineDiffEntry) => e.changed > 0).slice(0, 4).map((e) => (
                <div key={e.baselineId}>
                  <div className="mb-0.5 flex items-center gap-1">
                    <p className="truncate font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{e.key}</p>
                    <button
                      type="button"
                      aria-label={`${e.key} のベースラインを削除`}
                      onClick={() => onDeleteBaseline(e.baselineId)}
                      className="ml-auto rounded p-0.5 hover:bg-[light-dark(#f4f4f5,#27272a)]"
                    >
                      <Trash size={10} aria-hidden />
                    </button>
                  </div>
                  <DiffTriple entry={e} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}