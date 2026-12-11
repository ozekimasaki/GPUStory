import { useMemo, useSyncExternalStore } from 'react';
import { clearActionLog, getActionLog, subscribeActions, type ActionLogEntry } from '../stories/actions';

function preview(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'function') return 'ƒ';
  if (value instanceof Date) return value.toISOString();
  if (value instanceof File) return `File(${value.name})`;
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

function entrySummary(entry: ActionLogEntry): string {
  if (entry.args.length === 0) return '()';
  return `(${entry.args.map((arg) => preview(arg)).join(', ')})`;
}

function timeLabel(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(
    date.getSeconds(),
  ).padStart(2, '0')}`;
}

export function ActionsPanel({ storyKey }: { storyKey: string | null }) {
  const log = useSyncExternalStore(subscribeActions, getActionLog, getActionLog);
  const entries = useMemo(
    () => (storyKey ? log.filter((entry) => entry.storyKey === storyKey) : []),
    [log, storyKey],
  );

  if (!storyKey) {
    return (
      <div data-testid="actions-panel" className="flex h-full items-center justify-center p-4">
        <p className="text-xs text-muted-foreground">サイドバーで story を選ぶと Actions を表示します。</p>
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div data-testid="actions-panel" className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center">
        <p data-testid="actions-empty" className="text-xs text-muted-foreground">
          アクションはまだありません。
        </p>
        <p className="text-[10px] text-muted-foreground">
          argTypes の <code>action</code>、<code>parameters.actions.argTypesRegex</code>、または <code>fn()</code> で記録します。
        </p>
      </div>
    );
  }

  return (
    <div data-testid="actions-panel" className="flex h-full flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">{entries.length} 件</span>
        <button
          type="button"
          data-testid="actions-clear"
          onClick={clearActionLog}
          className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-accent"
        >
          Clear
        </button>
      </div>
      <ol data-testid="actions-list" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {entries.map((entry) => (
          <li key={entry.id} data-testid="action-entry" className="rounded border border-border px-2 py-1">
            <div className="flex items-baseline justify-between gap-2">
              <span data-testid="action-name" className="font-mono text-[11px] font-medium">
                {entry.name}
              </span>
              <time className="shrink-0 font-mono text-[10px] text-muted-foreground">{timeLabel(entry.at)}</time>
            </div>
            <div
              data-testid="action-args"
              className="max-h-24 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[10px] text-muted-foreground"
            >
              {entrySummary(entry)}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
