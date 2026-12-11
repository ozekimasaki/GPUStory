import { Check, ChevronLeft, ChevronRight, Link2, RotateCw, X } from 'lucide-react';

interface FocusBarProps {
  title: string;
  name: string;
  position: number;
  total: number;
  canPrev: boolean;
  canNext: boolean;
  copied: boolean;
  onPrev: () => void;
  onNext: () => void;
  onCopy: () => void;
  onRemount: () => void;
  onClose: () => void;
}

const button =
  'flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-[light-dark(#52525b,#a1a1aa)] hover:bg-[light-dark(#f4f4f5,#27272a)] disabled:opacity-40';

export function FocusBar({
  title,
  name,
  position,
  total,
  canPrev,
  canNext,
  copied,
  onPrev,
  onNext,
  onCopy,
  onRemount,
  onClose,
}: FocusBarProps) {
  return (
    <div
      data-testid="focus-bar"
      className="flex h-11 shrink-0 items-center gap-2 border-b px-3"
      style={{
        background: 'light-dark(#ffffff,#111113)',
        borderColor: 'light-dark(#e4e4e7,#27272a)',
      }}
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span data-testid="focus-title" className="min-w-0 truncate text-xs font-semibold">
            {title}
          </span>
          <span className="text-[light-dark(#71717a,#a1a1aa)]" aria-hidden>
            /
          </span>
          <span data-testid="focus-name" className="min-w-0 truncate text-xs text-[light-dark(#52525b,#a1a1aa)]">
            {name}
          </span>
          <span className="shrink-0 text-[11px] tabular-nums text-[light-dark(#71717a,#a1a1aa)]">
            {position} / {total}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onPrev}
          disabled={!canPrev}
          aria-label="前の story"
          title="前の story (k)"
          data-testid="focus-prev"
          className={`${button} w-9 justify-center px-0`}
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <ChevronLeft size={13} aria-hidden />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!canNext}
          aria-label="次の story"
          title="次の story (j)"
          data-testid="focus-next"
          className={`${button} w-9 justify-center px-0`}
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <ChevronRight size={13} aria-hidden />
        </button>
        <button
          type="button"
          onClick={onCopy}
          data-testid="focus-copy"
          data-copied={copied ? 'true' : 'false'}
          className={button}
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          {copied ? <Check size={13} aria-hidden /> : <Link2 size={13} aria-hidden />}
          <span className="max-sm:sr-only">{copied ? 'コピー済み' : 'リンク'}</span>
        </button>
        <button
          type="button"
          onClick={onRemount}
          data-testid="focus-remount"
          className={button}
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <RotateCw size={13} aria-hidden />
          <span className="max-sm:sr-only">再マウント</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="フォーカスを解除"
          title="フォーカスを解除 (Esc)"
          data-testid="focus-close"
          className={`${button} w-9 justify-center px-0`}
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <X size={13} aria-hidden />
        </button>
      </div>
      <span className="sr-only" role="status" aria-live="polite" data-testid="focus-status">
        {copied ? 'リンクをコピーしました' : ''}
      </span>
    </div>
  );
}
