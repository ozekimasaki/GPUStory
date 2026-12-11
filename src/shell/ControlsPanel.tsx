import { useEffect, useMemo, useState } from 'react';
import type { ArgTypes, StoryGlobals } from '../stories/types';
import {
  argDefaultSummary,
  argDescription,
  argLabel,
  argTableCategory,
  argTableHidden,
  controlToArg,
  controlVisible,
  isoDate,
  optionIndex,
  optionLabel,
  resolveControl,
  type ResolvedControl,
} from '../stories/controls';

interface ControlsPanelProps {
  storyKey: string;
  args: Record<string, unknown>;
  argTypes: ArgTypes;
  globals: StoryGlobals;
  overridden: ReadonlySet<string>;
  onSet: (key: string, value: unknown) => void;
  onResetKey: (key: string) => void;
  onResetAll: () => void;
}

interface Row {
  key: string;
  label: string;
  category: string;
  control: ResolvedControl;
  description: string;
  summary: string;
}

function displayValueOf(control: ResolvedControl, value: unknown): unknown {
  if (control.mapping) {
    for (const [option, mapped] of Object.entries(control.mapping)) {
      if (Object.is(mapped, value) || String(mapped) === String(value)) return option;
    }
  }
  return value;
}

function inputClass(): string {
  return 'rounded border border-border bg-background px-2 py-1 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';
}

function ObjectControl({
  id,
  value,
  onCommit,
}: {
  id: string;
  value: unknown;
  onCommit: (next: unknown) => void;
}) {
  const external = useMemo(() => {
    try {
      return JSON.stringify(value ?? {}, null, 2);
    } catch {
      return '{}';
    }
  }, [value]);
  const [draft, setDraft] = useState(external);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!dirty) setDraft(external);
  }, [external, dirty]);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        id={id}
        value={draft}
        rows={3}
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setDirty(true);
          try {
            onCommit(JSON.parse(event.target.value));
            setError('');
          } catch {
            setError('JSON として読めません');
          }
        }}
        onBlur={() => {
          setDirty(false);
          if (!error) return;
          setDraft(external);
          setError('');
        }}
        className={`${inputClass()} font-mono`}
      />
      {error && <span className="text-[10px] text-destructive">{error}</span>}
    </div>
  );
}

function ArgControl({
  id,
  row,
  value,
  onSet,
}: {
  id: string;
  row: Row;
  value: unknown;
  onSet: (value: unknown) => void;
}) {
  const control = row.control;
  if (control.kind === 'boolean') {
    return (
      <input
        id={id}
        type="checkbox"
        checked={!!value}
        onChange={(event) => onSet(event.target.checked)}
        className="h-4 w-4 accent-[light-dark(#18181b,#fafafa)]"
      />
    );
  }
  if (control.kind === 'number' || control.kind === 'range') {
    const numeric = typeof value === 'number' ? value : Number(value ?? 0);
    const common = {
      min: control.min,
      max: control.max,
      step: control.step ?? (control.kind === 'range' ? 1 : undefined),
      value: Number.isFinite(numeric) ? numeric : 0,
      onChange: (event: { target: { value: string } }) => onSet(Number(event.target.value)),
    };
    if (control.kind === 'range') {
      return (
        <div className="flex items-center gap-2">
          <input id={id} type="range" {...common} className="min-w-0 flex-1 accent-[light-dark(#18181b,#fafafa)]" />
          <output className="w-9 text-right font-mono text-[11px]">{Number.isFinite(numeric) ? numeric : 0}</output>
        </div>
      );
    }
    return <input id={id} type="number" {...common} className={`${inputClass()} w-24`} />;
  }
  if (control.kind === 'text') {
    return (
      <input
        id={id}
        type="text"
        value={typeof value === 'string' ? value : value === undefined ? '' : String(value)}
        onChange={(event) => onSet(event.target.value)}
        className={`${inputClass()} w-full max-w-64`}
      />
    );
  }
  if (control.kind === 'color') {
    const color = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
    return (
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={color} onChange={(event) => onSet(event.target.value)} className="h-7 w-10 rounded border border-border bg-background" />
        <span className="font-mono text-[11px] text-muted-foreground">{color}</span>
      </div>
    );
  }
  if (control.kind === 'date') {
    const iso = isoDate(value) || (typeof value === 'string' ? value.slice(0, 10) : '');
    return (
      <input
        id={id}
        type="date"
        value={iso}
        onChange={(event) => {
          const next = controlToArg(control, event.target.value);
          if (next !== undefined) onSet(next);
        }}
        className={inputClass()}
      />
    );
  }
  if (control.kind === 'file') {
    return (
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onSet(file);
          }}
          className="max-w-56 text-[11px]"
        />
        {value instanceof File && <span className="truncate font-mono text-[10px]">{value.name}</span>}
      </div>
    );
  }
  if (control.kind === 'select' || control.kind === 'multi-select') {
    if (control.kind === 'multi-select') {
      const shown = Array.isArray(value) ? value.map((item) => displayValueOf(control, item)) : [];
      const selected = new Set(shown.map((item) => optionIndex(control.options, item)));
      return (
        <select
          id={id}
          multiple
          size={Math.min(4, Math.max(2, control.options.length))}
          value={[...selected].filter((i) => i >= 0).map(String)}
          onChange={(event) => {
            const picked = Array.from(event.target.selectedOptions).map((option) => Number(option.value));
            onSet(controlToArg(control, picked));
          }}
          className={inputClass()}
        >
          {control.options.map((option, index) => (
            <option key={`${String(option)}-${index}`} value={index}>
              {optionLabel(control.labels, option)}
            </option>
          ))}
        </select>
      );
    }
    const shown = displayValueOf(control, value);
    const index = optionIndex(control.options, shown);
    return (
      <select
        id={id}
        value={index >= 0 ? String(index) : ''}
        onChange={(event) => onSet(controlToArg(control, Number(event.target.value)))}
        className={`${inputClass()} w-full max-w-56`}
      >
        {index < 0 && <option value="">—</option>}
        {control.options.map((option, optionIdx) => (
          <option key={`${String(option)}-${optionIdx}`} value={optionIdx}>
            {optionLabel(control.labels, option)}
          </option>
        ))}
      </select>
    );
  }
  if (control.kind === 'radio' || control.kind === 'inline-radio') {
    const shown = displayValueOf(control, value);
    const index = optionIndex(control.options, shown);
    return (
      <div className={control.kind === 'inline-radio' ? 'flex flex-wrap gap-3' : 'flex flex-col gap-1'}>
        {control.options.map((option, optionIdx) => (
          <label key={`${String(option)}-${optionIdx}`} className="flex items-center gap-1.5 text-xs">
            <input
              type="radio"
              name={id}
              data-option-index={optionIdx}
              checked={index === optionIdx}
              onChange={() => onSet(controlToArg(control, optionIdx))}
              className="h-3.5 w-3.5"
            />
            {optionLabel(control.labels, option)}
          </label>
        ))}
      </div>
    );
  }
  if (control.kind === 'check' || control.kind === 'inline-check') {
    const current = Array.isArray(value) ? value : [];
    const checked = new Set(current.map((item) => optionIndex(control.options, displayValueOf(control, item))));
    return (
      <div className={control.kind === 'inline-check' ? 'flex flex-wrap gap-3' : 'flex flex-col gap-1'}>
        {control.options.map((option, optionIdx) => (
          <label key={`${String(option)}-${optionIdx}`} className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              data-option-index={optionIdx}
              checked={checked.has(optionIdx)}
              onChange={(event) => {
                const next = new Set(checked);
                if (event.target.checked) next.add(optionIdx);
                else next.delete(optionIdx);
                onSet(controlToArg(control, [...next].sort((a, b) => a - b)));
              }}
              className="h-3.5 w-3.5"
            />
            {optionLabel(control.labels, option)}
          </label>
        ))}
      </div>
    );
  }
  if (control.kind === 'object') {
    return <ObjectControl id={id} value={value} onCommit={onSet} />;
  }
  return <span className="text-[11px] text-muted-foreground">{String(value ?? '')}</span>;
}

export function ControlsPanel({
  storyKey,
  args,
  argTypes,
  globals,
  overridden,
  onSet,
  onResetKey,
  onResetAll,
}: ControlsPanelProps) {
  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const [key, argType] of Object.entries(argTypes ?? {})) {
      if (argTableHidden(argType)) continue;
      if (!controlVisible(argType, args, globals)) continue;
      const control = resolveControl(argType, args[key]);
      if (!control.kind) continue;
      out.push({
        key,
        label: argLabel(key, argType),
        category: argTableCategory(argType),
        control,
        description: argDescription(argType),
        summary: argDefaultSummary(argType),
      });
    }
    return out;
  }, [argTypes, args, globals]);

  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) {
      const list = map.get(row.category) ?? [];
      list.push(row);
      map.set(row.category, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.label.localeCompare(b.label, 'ja'));
    }
    return [...map.entries()].sort((a, b) => {
      if (a[0] === 'Arguments') return -1;
      if (b[0] === 'Arguments') return 1;
      return a[0].localeCompare(b[0], 'ja');
    });
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div data-testid="controls-panel" className="flex h-full items-center justify-center p-4">
        <p data-testid="controls-empty" className="text-xs text-muted-foreground">
          この story には操作できる Controls がありません。
        </p>
      </div>
    );
  }

  return (
    <div data-testid="controls-panel" data-story-key={storyKey} className="h-full overflow-y-auto p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-muted-foreground">{storyKey}</span>
        <button
          type="button"
          data-testid="controls-reset"
          onClick={onResetAll}
          disabled={overridden.size === 0}
          className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-accent disabled:opacity-40"
        >
          Reset
        </button>
      </div>
      {grouped.map(([category, list]) => (
        <section key={category} className="mb-3" aria-label={category}>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{category}</h3>
          <div className="flex flex-col gap-2">
            {list.map((row) => {
              const id = `control-${row.key}`;
              const value = args[row.key];
              return (
                <div
                  key={row.key}
                  data-testid={`controls-row-${row.key}`}
                  data-control-kind={row.control.kind}
                  className="grid grid-cols-[minmax(90px,140px)_1fr_20px] items-start gap-2"
                >
                  <label htmlFor={id} className="truncate pt-1 text-xs font-medium" title={row.description || undefined}>
                    {row.label}
                  </label>
                  <div className="min-w-0">
                    <ArgControl id={id} row={row} value={value} onSet={(next) => onSet(row.key, next)} />
                    {row.summary && <p className="mt-0.5 text-[10px] text-muted-foreground">{row.summary}</p>}
                  </div>
                  <button
                    type="button"
                    data-testid={`controls-reset-${row.key}`}
                    onClick={() => onResetKey(row.key)}
                    aria-label={`${row.label} を既定値に戻す`}
                    title="既定値に戻す"
                    disabled={!overridden.has(row.key)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-accent disabled:invisible"
                  >
                    ↺
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
