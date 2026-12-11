import { useMemo, useSyncExternalStore } from 'react';
import {
  clearInteractions,
  getInteractionEntries,
  subscribeInteractions,
  type InteractionRecord,
} from '../stories/lifecycle';

function statusLabel(status: InteractionRecord['status']): string {
  return status === 'running' ? '実行中' : status === 'done' ? '成功' : status === 'cancelled' ? '中断' : '失敗';
}

function timeLabel(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(
    date.getSeconds(),
  ).padStart(2, '0')}`;
}

export function InteractionsPanel({ storyKey }: { storyKey: string | null }) {
  const entries = useSyncExternalStore(subscribeInteractions, getInteractionEntries, getInteractionEntries);
  const rows = useMemo(
    () => (storyKey ? entries.filter((entry) => entry.storyKey === storyKey) : []),
    [entries, storyKey],
  );

  if (!storyKey) {
    return (
      <div data-testid="interactions-panel" className="flex h-full items-center justify-center p-4">
        <p className="text-xs text-muted-foreground">サイドバーで story を選ぶと Interactions を表示します。</p>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div data-testid="interactions-panel" className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center">
        <p data-testid="interactions-empty" className="text-xs text-muted-foreground">
          実行ログはまだありません。
        </p>
        <p className="text-[10px] text-muted-foreground">
          loaders、play、beforeEach、afterEach を持つ story で記録します。
        </p>
      </div>
    );
  }

  return (
    <div data-testid="interactions-panel" className="flex h-full flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">
          {rows.length} セル / {rows.reduce((sum, row) => sum + row.steps.length, 0)} step
        </span>
        <button
          type="button"
          data-testid="interactions-clear"
          onClick={clearInteractions}
          className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-accent"
        >
          Clear
        </button>
      </div>
      <ol data-testid="interactions-list" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {rows.map((entry) => (
          <li
            key={entry.cellKey}
            data-testid="interaction-entry"
            data-status={entry.status}
            data-phase={entry.phase}
            className="rounded border border-border px-2 py-1"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[11px] font-medium">{entry.storyId.split('/').pop()}</span>
              <span
                data-testid="interaction-status"
                data-status={entry.status}
                className={`text-[10px] font-medium ${
                  entry.status === 'error'
                    ? 'text-[light-dark(#dc2626,#f87171)]'
                    : entry.status === 'done'
                      ? 'text-[light-dark(#15803d,#4ade80)]'
                      : 'text-muted-foreground'
                }`}
              >
                {statusLabel(entry.status)} · run {entry.run}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 text-[10px] text-muted-foreground">
              <span>
                {entry.phase}
                {entry.endedAt ? ` · ${timeLabel(entry.startedAt)}→${timeLabel(entry.endedAt)}` : ` · ${timeLabel(entry.startedAt)}`}
              </span>
              <span className="font-mono">{entry.cellKey.split('/').slice(-3).join('/')}</span>
            </div>
            {entry.steps.length > 0 && (
              <ol data-testid="interaction-steps" className="mt-1 flex flex-col gap-0.5">
                {entry.steps.map((step) => (
                  <li
                    key={step.id}
                    data-testid="interaction-step"
                    data-status={step.status}
                    className="flex items-baseline justify-between gap-2 text-[11px]"
                    style={{ paddingLeft: step.depth * 10 }}
                  >
                    <span className="truncate font-mono">{step.name}</span>
                    <span
                      className={
                        step.status === 'error'
                          ? 'text-[light-dark(#dc2626,#f87171)]'
                          : step.status === 'done'
                            ? 'text-[light-dark(#15803d,#4ade80)]'
                            : 'text-muted-foreground'
                      }
                    >
                      {step.status}
                      {step.durationMs !== undefined ? ` · ${step.durationMs}ms` : ''}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {entry.error && (
              <p
                data-testid="interaction-error"
                className="mt-1 whitespace-pre-wrap break-words rounded bg-[light-dark(#fef2f2,#450a0a)] px-1.5 py-1 font-mono text-[10px] text-[light-dark(#b91c1c,#fca5a5)]"
              >
                {entry.error}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
