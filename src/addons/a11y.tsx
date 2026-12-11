import { useCallback, useSyncExternalStore } from 'react';
import { addons } from '../stories/addonStore';
import { defineAddon } from '../stories/addons';
import type { A11yParameters } from '../a11y/axe';
import { clearA11y, getA11yState, subscribeA11y } from '../a11y/store';
import { runA11yForStory } from '../a11y/runner';
import type { StoryParameters } from '../stories/types';
import { HIGHLIGHT } from './highlight';

function A11yPanel({ storyId, parameters }: { storyId: string | null; parameters?: StoryParameters }) {
  const state = useSyncExternalStore(subscribeA11y, getA11yState, getA11yState);
  const key = storyId ?? 'all';
  const config = (parameters?.a11y ?? {}) as A11yParameters;
  const report = state.reports[key] ?? null;
  const status = state.statuses[key] ?? 'idle';
  const error = state.errors[key] ?? null;
  const run = useCallback(() => {
    void runA11yForStory(storyId, config);
  }, [storyId, config]);
  const highlight = useCallback((target: string[]) => {
    if (target[0]) addons.getChannel().emit(HIGHLIGHT, target[0]);
  }, []);

  if (config.disable) {
    return (
      <div className="p-3 text-xs" data-testid="a11y-panel">
        <p data-testid="a11y-disabled">parameters.a11y.disable により無効化されています。</p>
      </div>
    );
  }
  if (config.manual) {
    return (
      <div className="p-3 text-xs" data-testid="a11y-panel">
        <p data-testid="a11y-manual">parameters.a11y.manual: 自動チェックの対象外です。</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-3 text-xs" data-testid="a11y-panel">
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="a11y-run"
          disabled={status === 'running'}
          onClick={run}
          className="rounded border border-border px-2 py-1 font-medium disabled:opacity-50"
        >
          {status === 'running' ? 'axe 実行中…' : 'Run accessibility tests'}
        </button>
        <button
          type="button"
          data-testid="a11y-clear"
          onClick={() => clearA11y(key)}
          className="rounded px-2 py-1 text-muted-foreground hover:bg-accent"
        >
          Clear
        </button>
      </div>
      {status === 'error' && (
        <p data-testid="a11y-error" className="text-red-600">
          {error}
        </p>
      )}
      {report && (
        <>
          <p data-testid="a11y-summary">
            violations {report.violations.length} / passes {report.passes} / incomplete {report.incomplete} ·{' '}
            {report.engine}
          </p>
          {report.violations.length === 0 ? (
            <p data-testid="a11y-empty">違反はありません。</p>
          ) : (
            <ul data-testid="a11y-violations" className="flex flex-col gap-2">
              {report.violations.map((violation) => (
                <li key={violation.id} data-testid={`a11y-violation-${violation.id}`} className="rounded border border-border p-2">
                  <p className="font-medium">
                    {violation.id} ({violation.impact ?? 'unknown'})
                  </p>
                  <p className="text-muted-foreground">{violation.help}</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {violation.nodes.map((node, index) => (
                      <li key={`${violation.id}-${index}`}>
                        <button
                          type="button"
                          data-testid={`a11y-node-${violation.id}-${index}`}
                          onClick={() => highlight(node.target)}
                          className="w-full break-all rounded px-1 text-left font-mono text-[10px] text-muted-foreground hover:bg-accent"
                        >
                          {node.target.join(' ')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <a href={report.violations[0]?.helpUrl} target="_blank" rel="noreferrer" className="text-muted-foreground underline">
            axe rule docs
          </a>
        </>
      )}
      {!report && status !== 'running' && status !== 'error' && (
        <p data-testid="a11y-idle" className="text-muted-foreground">
          この story の frame を axe-core で検査します。
        </p>
      )}
    </div>
  );
}

defineAddon({
  id: 'storybook/a11y',
  title: 'Accessibility',
  panel: {
    title: 'Accessibility',
    order: 30,
    render: (props) => <A11yPanel storyId={props.storyId} parameters={props.parameters} />,
  },
});

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__scA11y = {
    run: (storyId: string | null, parameters?: A11yParameters) => runA11yForStory(storyId, parameters),
    state: getA11yState,
    clear: clearA11y,
  };
}