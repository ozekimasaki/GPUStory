import { useMemo, useState, useSyncExternalStore } from 'react';
import { Copy, Download, FileDown, X } from 'lucide-react';
import { buildExportModel, DEFAULT_EXPORT_FORMAT, generateExport, listExportFormats } from '../export';
import type { ExportFile, ExportModel } from '../export';
import { storyStore } from '../stories/store';
import type { StoryInstance } from '../stories/types';

interface ExportPanelProps {
  instances: readonly StoryInstance[];
  onClose: () => void;
}

function saveBlob(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const mime = (language: string): string =>
  language === 'html' ? 'text/html' : language === 'json' ? 'application/json' : 'text/plain';

export function ExportPanel({ instances, onClose }: ExportPanelProps) {
  const registry = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const formats = useMemo(() => listExportFormats(), []);
  const [storyId, setStoryId] = useState<string | null>(null);
  const [formatId, setFormatId] = useState(DEFAULT_EXPORT_FORMAT);
  const [model, setModel] = useState<ExportModel | null>(null);
  const [files, setFiles] = useState<ExportFile[]>([]);
  const [preview, setPreview] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const rendered = useMemo(() => new Set(instances.map((i) => i.storyId)), [instances]);
  const options = useMemo(
    () =>
      [...registry.stories].sort((a, b) => {
        const ra = rendered.has(a.id) ? 0 : 1;
        const rb = rendered.has(b.id) ? 0 : 1;
        return ra - rb || a.title.localeCompare(b.title);
      }),
    [registry.stories, rendered],
  );
  const activeStory = storyId ?? options[0]?.id ?? '';
  const activeFormat = formats.find((f) => f.id === formatId) ?? formats[0];

  const build = (): ExportModel | null => {
    const meta = options.find((s) => s.id === activeStory);
    if (!meta) {
      setError('ストーリーが選ばれていません');
      return null;
    }
    const next = buildExportModel(meta, instances);
    setModel(next);
    return next;
  };

  const generate = () => {
    setError(null);
    const next = build();
    if (!next) return;
    try {
      const out = generateExport(next, activeFormat.id);
      setFiles(out);
      setPreview(0);
      if (out.length === 0) setError('ファイルが生成されませんでした');
    } catch (e) {
      setFiles([]);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const current = files[preview];

  return (
    <section
      aria-label="コンポーネントとして保存"
      data-testid="export-panel"
      data-format={activeFormat?.id ?? ''}
      data-files={files.length}
      className="fixed right-3 top-14 z-20 flex max-h-[78vh] w-[26rem] flex-col gap-2 rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="flex items-center gap-2">
        <h2 className="text-xs font-semibold">Export</h2>
        <span className="font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">{activeFormat?.extension}</span>
        <button
          type="button"
          aria-label="閉じる"
          data-testid="export-close"
          onClick={onClose}
          className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
        >
          <X size={12} aria-hidden />
        </button>
      </div>

      <label className="flex items-center gap-1">
        <span className="w-12 shrink-0 text-[light-dark(#71717a,#a1a1aa)]">story</span>
        <select
          value={activeStory}
          aria-label="保存するストーリー"
          data-testid="export-story"
          onChange={(e) => {
            setStoryId(e.target.value);
            setFiles([]);
            setModel(null);
          }}
          className="h-7 min-w-0 flex-1 rounded border bg-transparent px-1 font-mono text-[11px]"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          {options.length === 0 && <option value="">(ストーリーなし)</option>}
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {rendered.has(s.id) ? '' : '· '}
              {s.title} — {s.id}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-1">
        <span className="w-12 shrink-0 text-[light-dark(#71717a,#a1a1aa)]">format</span>
        <select
          value={activeFormat?.id}
          aria-label="保存形式"
          data-testid="export-format"
          onChange={(e) => {
            setFormatId(e.target.value);
            setFiles([]);
            setPreview(0);
          }}
          className="h-7 min-w-0 flex-1 rounded border bg-transparent px-1 text-[11px]"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          {formats.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label} ({f.extension})
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="export-generate"
          onClick={generate}
          className="h-7 shrink-0 rounded border px-2 font-medium"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          生成
        </button>
      </label>

      {activeFormat && (
        <p className="text-[10px] leading-4 text-[light-dark(#71717a,#a1a1aa)]">
          検証: {activeFormat.validator}
          {activeFormat.dependencies.length > 0 && ` / 依存: ${activeFormat.dependencies.map((d) => d.name).join(', ')}`}
        </p>
      )}
      {error && (
        <p data-testid="export-error" className="text-[10px] text-[light-dark(#991b1b,#f87171)]">
          {error}
        </p>
      )}

      {model && model.notes.length > 0 && (
        <ul className="max-h-20 overflow-y-auto rounded bg-[light-dark(#fffbeb,#2a2110)] px-2 py-1 text-[10px] text-[light-dark(#92400e,#fbbf24)]">
          {model.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-1">
            {files.map((f, i) => (
              <button
                key={f.path}
                type="button"
                data-testid={`export-file-${f.path}`}
                data-format={activeFormat.id}
                aria-pressed={i === preview}
                onClick={() => setPreview(i)}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                  i === preview ? 'bg-[light-dark(#18181b,#fafafa)] text-[light-dark(#fafafa,#18181b)]' : ''
                }`}
                style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
              >
                {f.path}
              </button>
            ))}
            <button
              type="button"
              aria-label="生成したファイルをすべて保存"
              data-testid="export-save-all"
              title="生成したファイルをすべて保存（同一名の衝突回避のため形式名を前置）"
              onClick={() => files.forEach((f) => saveBlob(`${activeFormat.id}__${f.path}`, f.content, mime(f.language)))}
              className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
            >
              <FileDown size={12} aria-hidden />
            </button>
          </div>

          {current && (
            <>
              <div className="flex items-center gap-1">
                <span className="truncate font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">
                  {current.path} · {current.language} · {new Blob([current.content]).size}B
                </span>
                <button
                  type="button"
                  aria-label="表示中の内容をコピー"
                  data-testid="export-copy"
                  onClick={() => void navigator.clipboard.writeText(current.content)}
                  className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
                >
                  <Copy size={12} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="表示中の内容を保存"
                  data-testid="export-save"
                  onClick={() => saveBlob(current.path, current.content, mime(current.language))}
                  className="rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
                >
                  <Download size={12} aria-hidden />
                </button>
              </div>
              <pre
                data-testid="export-preview"
                data-format={activeFormat.id}
                className="max-h-[42vh] flex-1 overflow-auto rounded border p-2 font-mono text-[10px] leading-4"
                style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)', background: 'light-dark(#fafafa,#101013)' }}
              >
                {current.content}
              </pre>
            </>
          )}
        </>
      )}

      {files.length === 0 && !error && (
        <div className="flex items-center gap-1">
          <p className="min-w-0 flex-1 text-[10px] text-[light-dark(#71717a,#a1a1aa)]">
            表示中のセルから DOM を取得して生成します。未描画のバリアントは注記つきでスキップされます。
          </p>
          <button
            type="button"
            aria-label="モデル JSON をコピー"
            onClick={() => {
              const next = model ?? build();
              if (next) void navigator.clipboard.writeText(JSON.stringify(next, null, 2));
            }}
            className="shrink-0 rounded border px-1 py-0.5 text-[10px]"
            style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          >
            model JSON
          </button>
        </div>
      )}
    </section>
  );
}
