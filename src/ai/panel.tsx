import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import type { PluginContext } from '../plugins/types';
import type { AiLogEntry } from '../core/index.ts';
import { runAiTurn } from './chat';
import { fetchAiStatus, type AiStatus } from './client';

const EXAMPLES = ['このセルを中央に', '右に 120 動かして', 'ダークテーマで 3 増やして', '注釈を付けて', 'フィルタを解除して'];

export function AiPanel({ ctx, onClose }: { ctx: PluginContext; onClose: () => void }) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [log, setLog] = useState<AiLogEntry[]>([]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void fetchAiStatus().then(setStatus);
  }, []);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__scAiLog = log;
  }, [log]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log.length]);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || running) return;
    setRunning(true);
    setInput('');
    try {
      const entries = await runAiTurn(ctx, t);
      setLog((prev) => [...prev, ...entries]);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section
      aria-label="AI アシスタント"
      className="fixed bottom-10 right-3 z-20 flex max-h-[70vh] w-96 flex-col gap-2 rounded-lg border p-3 text-xs shadow-lg"
      style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
    >
      <div className="flex items-center gap-2">
        <h2 className="text-xs font-semibold">AI</h2>
        <span
          className="rounded px-1.5 py-0.5 font-mono text-[10px]"
          style={{
            background: status?.configured ? 'light-dark(#dcfce7,#14532d)' : 'light-dark(#fef3c7,#451a03)',
            color: status?.configured ? 'light-dark(#166534,#4ade80)' : 'light-dark(#92400e,#fbbf24)',
          }}
        >
          {status === null ? '…' : status.configured ? `live: ${status.model ?? 'model'}` : 'mock'}
        </span>
        <button type="button" aria-label="閉じる" onClick={onClose} className="ml-auto rounded p-1 hover:bg-[light-dark(#f4f4f5,#27272a)]">
          <X size={12} aria-hidden />
        </button>
      </div>

      {status && !status.configured && (
        <p className="text-[10px] text-[light-dark(#71717a,#a1a1aa)]">
          .env 未設定のためモック応答で動作中。STORYCANVAS_AI_BASE_URL / _MODEL / _API_KEY を設定すると実モデルへ切り替わります。
        </p>
      )}

      <div ref={logRef} className="flex min-h-24 flex-1 flex-col gap-1 overflow-y-auto" aria-live="polite">
        {log.length === 0 && (
          <p className="text-[light-dark(#71717a,#a1a1aa)]">自然言語でキャンバスを操作できます（移動・フォーカス・追加・フィルタ・注釈）。story の生成はしません。</p>
        )}
        {log.map((e) => (
          <p
            key={e.id}
            className={`whitespace-pre-wrap rounded px-1.5 py-1 ${
              e.role === 'user'
                ? 'bg-[light-dark(#f4f4f5,#27272a)]'
                : e.role === 'tool'
                  ? 'font-mono text-[10px] text-[light-dark(#52525b,#d4d4d8)]'
                  : e.role === 'error'
                    ? 'text-[light-dark(#991b1b,#f87171)]'
                    : ''
            }`}
          >
            {e.text}
          </p>
        ))}
      </div>

      <div className="flex flex-wrap gap-1">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            disabled={running}
            onClick={() => void send(ex)}
            className="rounded-full border px-2 py-0.5 text-[10px] disabled:opacity-40"
            style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
          >
            {ex}
          </button>
        ))}
      </div>

      <form
        className="flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="AI への指示"
          placeholder="指示を入力"
          className="h-7 flex-1 rounded border bg-transparent px-2 outline-none"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        />
        <button
          type="submit"
          disabled={running || !input.trim()}
          aria-label="送信"
          className="flex h-7 items-center gap-1 rounded border px-2 font-medium disabled:opacity-40"
          style={{ borderColor: 'light-dark(#e4e4e7,#2c2c31)' }}
        >
          <Send size={11} aria-hidden />
          {running ? '実行中' : '送信'}
        </button>
      </form>
    </section>
  );
}
