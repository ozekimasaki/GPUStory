import { useState } from 'react';
import { Copy, Trash, X } from 'lucide-react';
import type { MarkRecord } from '../../vite/agent';
import type { MarkInput } from '../plugins/types';

interface MarksPanelProps {
  marks: readonly MarkRecord[];
  canTarget: boolean;
  onAdd: (input: MarkInput) => Promise<MarkRecord | null>;
  onRemove: (id: string) => Promise<boolean>;
  onResolved: (id: string, resolved: boolean) => Promise<boolean>;
  onClose: () => void;
}

export function marksMarkdown(marks: readonly MarkRecord[]): string {
  const open = marks.filter((m) => !m.resolved);
  const lines = ['## StoryCanvas marks', ''];
  if (open.length === 0) lines.push('_no open marks_');
  for (const m of open) {
    lines.push(
      `- **${m.kind}** \`${m.targetId.slice(0, 12)}\`${m.toId ? ` → \`${m.toId.slice(0, 12)}\`` : ''}${m.text ? ` — ${m.text}` : ''} (${m.createdAt})`,
    );
  }
  return lines.join('\n');
}

export function MarksPanel({ marks, canTarget, onAdd, onRemove, onResolved, onClose }: MarksPanelProps) {
  const [kind, setKind] = useState<MarkRecord['kind']>('pin');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const open = marks.filter((m) => !m.resolved);

  const add = async () => {
    setError(null);
    const mark = await onAdd({ kind, text: text.trim() || '確認' });
    if (!mark) setError('対象が見つかりません（要素を選択するか、選択なしでビュー中央に置く）');
    else setText('');
  };

  return (
    <section
      aria-label="注釈"
      data-testid="marks-panel"
      data-open={open.length}
      className="fixed left-3 top-14 z-20 flex max-h-[60vh] w-80 flex-col gap-2 rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="flex items-center gap-2">
        <h2 className="text-xs font-semibold">Marks</h2>
        <span className="font-mono text-[10px] text-[light-dark(#71717a,#a1a1aa)]">
          未解決 {open.length} / {marks.length}
        </span>
        <button
          type="button"
          aria-label="markdown をコピー"
          data-testid="marks-copy"
          onClick={() => navigator.clipboard.writeText(marksMarkdown(marks))}
          className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
        >
          <Copy size={12} aria-hidden />
        </button>
        <button
          type="button"
          aria-label="閉じる"
          data-testid="marks-close"
          onClick={onClose}
          className="rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]"
        >
          <X size={12} aria-hidden />
        </button>
      </div>

      <div className="flex gap-1">
        <select
          value={kind}
          aria-label="注釈の種類"
          data-testid="marks-kind"
          onChange={(e) => setKind(e.target.value as MarkRecord['kind'])}
          className="h-7 rounded border bg-transparent px-1"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          <option value="pin">pin</option>
          <option value="note">note</option>
        </select>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="注釈のテキスト"
          data-testid="marks-text"
          placeholder={canTarget ? '選択中の要素に置く' : 'ビュー中央に置く'}
          className="h-7 flex-1 rounded border bg-transparent px-2 outline-none"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        />
        <button
          type="button"
          data-testid="marks-add"
          onClick={() => void add()}
          className="h-7 rounded border px-2 font-medium"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          追加
        </button>
      </div>
      {error && <p className="text-[10px] text-[light-dark(#991b1b,#f87171)]">{error}</p>}

      <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {marks.length === 0 && <p className="text-[light-dark(#71717a,#a1a1aa)]">注釈なし。MCP の mark と同じストア（.marks/marks.json）を共有します。</p>}
        {marks.map((m) => (
          <div
            key={m.id}
            data-testid={`mark-item-${m.id}`}
            className={`flex items-start gap-1 rounded px-1.5 py-1 ${m.resolved ? 'opacity-60' : 'bg-[light-dark(#f4f4f5,#27272a)]'}`}
          >
            <span className="shrink-0 rounded bg-[light-dark(#f4f4f5,#27272a)] px-1 font-mono text-[10px]">{m.kind}</span>
            <span className={`min-w-0 flex-1 break-words ${m.resolved ? 'line-through' : ''}`}>{m.text || '(テキストなし)'}</span>
            <label className="flex shrink-0 items-center gap-1 text-[10px]">
              <input
                type="checkbox"
                checked={!!m.resolved}
                aria-label={`${m.id.slice(0, 8)} を解決済みにする`}
                data-testid={`mark-resolve-${m.id}`}
                onChange={(e) => void onResolved(m.id, e.target.checked)}
              />
              解決
            </label>
            <button
              type="button"
              aria-label={`${m.id.slice(0, 8)} を削除`}
              data-testid={`mark-delete-${m.id}`}
              onClick={() => void onRemove(m.id)}
              className="shrink-0 rounded p-0.5 hover:bg-[light-dark(#f4f4f5,#27272a)]"
            >
              <Trash size={11} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
