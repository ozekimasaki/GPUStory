import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

const shortcuts: readonly [string, string][] = [
  ['/', 'ストーリー検索にフォーカス'],
  ['j / k', '次の story / 前の story'],
  ['Enter', '検索結果の先頭を開く'],
  ['f', '全体をフィット'],
  ['a', 'Controls / Actions / Interactions パネル切替'],
  ['e', '編集モード切替'],
  ['s', 'スナップ切替（編集モード中）'],
  ['Esc', '選択・フォーカス・検索を解除'],
  ['?', 'この一覧を表示'],
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sc-shortcuts-title"
        data-testid="shortcuts-dialog"
        className="w-full max-w-sm rounded-xl border bg-[light-dark(#ffffff,#18181b)] p-4 shadow-xl"
        style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="sc-shortcuts-title" className="text-sm font-semibold">
            キーボードショートカット
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            data-testid="shortcuts-close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[light-dark(#71717a,#a1a1aa)] hover:bg-[light-dark(#f4f4f5,#27272a)]"
          >
            <X size={15} aria-hidden />
          </button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          {shortcuts.map(([key, label]) => (
            <div key={key} className="contents">
              <dt>
                <kbd className="rounded border px-1.5 py-0.5 font-mono text-[10px]" style={{ borderColor: 'light-dark(#e4e4e7,#3f3f46)' }}>
                  {key}
                </kbd>
              </dt>
              <dd className="text-[light-dark(#52525b,#a1a1aa)]">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
