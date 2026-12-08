import type { GpuCanvasStats } from '../canvas/adapter';

interface StatusBarProps {
  stats: GpuCanvasStats | null;
  heapMB: number | null;
  fps: number;
  shown: number;
  total: number;
  capped: boolean;
  cap: number;
  liveCount: number;
  placeholderCount: number;
  agentAgeMs?: number;
  agentMarks?: number;
  editOn?: boolean;
  editScope?: 'cell' | 'content';
  snapOn?: boolean;
}

export function StatusBar({ stats, heapMB, fps, shown, total, capped, cap, liveCount, placeholderCount, agentAgeMs, agentMarks, editOn, editScope = 'cell', snapOn = true }: StatusBarProps) {
  return (
    <footer
      className="fixed inset-x-0 bottom-0 z-10 flex h-8 items-center gap-3 overflow-x-auto border-t px-3 font-mono text-[11px] text-[light-dark(#71717a,#a1a1aa)]"
      style={{ background: 'light-dark(#ffffff, #111113)', borderColor: 'light-dark(#e4e4e7, #27272a)' }}
    >
      {capped && (
        <span className="shrink-0 rounded px-1.5 py-0.5 font-sans font-medium text-[light-dark(#92400e,#fbbf24)]" style={{ background: 'light-dark(#fef3c7,#451a03)' }}>
          DOM モード: {shown} / {total} 件表示（上限 {cap}）— 検索・タグで絞り込み
        </span>
      )}
      <span className="shrink-0">mode={stats?.mode ?? '…'}</span>
      <span className="shrink-0">nodes={stats?.nodes ?? 0}</span>
      <span className="shrink-0">visible={stats?.visible ?? 0}</span>
      <span className="shrink-0">pending={stats?.pending ?? 0}</span>
      <span className="shrink-0">live={liveCount}</span>
      <span className="shrink-0">ph={placeholderCount}</span>
      <span className="shrink-0">fps={fps}</span>
      <span className="shrink-0">heap={heapMB ?? '—'}MB</span>
      {agentAgeMs !== undefined && agentAgeMs > 0 && (
        <span className="shrink-0">agent={(Math.round(agentAgeMs / 100) / 10).toFixed(1)}s</span>
      )}
      {agentMarks !== undefined && agentMarks > 0 && <span className="shrink-0">marks={agentMarks}</span>}
      {editOn && (
        <span className="shrink-0 rounded px-1.5 py-0.5 font-sans text-[light-dark(#1d4ed8,#93c5fd)]" style={{ background: 'light-dark(#eff6ff,#172554)' }}>
          {editScope === 'content'
            ? 'Edit[内容]: クリックで要素選択 / ドラッグ・ハンドルで編集 / Shift+クリックで複数 / Esc でセルへ'
            : `Edit[セル]: クリックで選択 / 再クリック・Enter で内容へ / 空白ドラッグで範囲選択 / Snap ${snapOn ? 'on' : 'off'}`}
        </span>
      )}
      <span className="ml-auto shrink-0">表示 {shown} / {total}</span>
    </footer>
  );
}