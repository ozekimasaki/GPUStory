type EmptyStateProps = { reason: 'no-stories' } | { reason: 'filter'; onClear: () => void };

export function EmptyState(props: EmptyStateProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-8 top-14 z-10 flex items-center justify-center">
      <div
        data-testid="empty-state"
        data-reason={props.reason}
        className="pointer-events-auto flex flex-col items-center gap-3 rounded-xl border px-8 py-6 text-center"
        style={{ background: 'light-dark(#ffffff, #16161a)', borderColor: 'light-dark(#e4e4e7, #2c2c31)' }}
      >
        <p className="text-sm font-medium">
          {props.reason === 'filter' ? '該当するストーリーがありません' : 'ストーリーが登録されていません'}
        </p>
        <p className="text-xs text-[light-dark(#71717a,#a1a1aa)]">
          {props.reason === 'filter' ? '検索語またはタグを変更してください' : '.storybook/main.ts の stories と、指定したファイルを確認してください'}
        </p>
        {props.reason === 'filter' ? (
          <button
            type="button"
            onClick={props.onClear}
            className="sc-ctl rounded-md border px-3 text-xs font-medium hover:bg-[light-dark(#f4f4f5,#27272a)]"
            style={{ borderColor: 'light-dark(#e4e4e7, #27272a)' }}
          >
            フィルタをクリア
          </button>
        ) : (
          <p className="text-xs text-[light-dark(#71717a,#a1a1aa)]">設定方法は README の Quick start を参照してください</p>
        )}
      </div>
    </div>
  );
}