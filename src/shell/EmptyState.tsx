interface EmptyStateProps {
  onClear: () => void;
}

export function EmptyState({ onClear }: EmptyStateProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-8 top-14 z-10 flex items-center justify-center">
      <div
        className="pointer-events-auto flex flex-col items-center gap-3 rounded-xl border px-8 py-6 text-center"
        style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
      >
        <p className="text-sm font-medium">該当するストーリーがありません</p>
        <p className="text-xs text-[light-dark(#71717a,#a1a1aa)]">検索語またはタグを変更してください</p>
        <button
          type="button"
          onClick={onClear}
          className="h-7 rounded-md border px-3 text-xs font-medium hover:bg-[light-dark(#f4f4f5,#27272a)]"
          style={{ borderColor: 'light-dark(#e4e4e7, #27272a)' }}
        >
          フィルタをクリア
        </button>
      </div>
    </div>
  );
}