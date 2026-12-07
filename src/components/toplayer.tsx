import { useId, type ReactNode } from 'react';

// セル内オーバーレイ。document.body への portal や showModal() は
// ノード外＝gpucanvas の snapshot 外に出るため、ノード内で重ねて描く。

function Backdrop({ onDismiss }: { onDismiss?: () => void }) {
  return <div data-toplayer-backdrop="" onClick={onDismiss} className="absolute inset-0 bg-black/40 dark:bg-black/55" />;
}

interface DialogProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  role?: 'dialog' | 'alertdialog';
  widthClass?: string;
  onDismiss?: () => void;
}

export function CellDialog({ title, description, actions, role = 'dialog', widthClass = 'w-72', onDismiss }: DialogProps) {
  const id = useId();
  return (
    <div data-toplayer="dialog" className="absolute inset-0 flex items-center justify-center p-4">
      <Backdrop onDismiss={onDismiss} />
      <div
        data-toplayer-panel=""
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={`relative ${widthClass} rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-md`}
      >
        <h3 id={`${id}-title`} className="text-sm font-semibold">
          {title}
        </h3>
        {description ? (
          <p id={`${id}-desc`} className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {actions ? <div className="mt-4 flex justify-end gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

interface SheetProps {
  title: string;
  children?: ReactNode;
  onDismiss?: () => void;
}

export function CellSheet({ title, children, onDismiss }: SheetProps) {
  const id = useId();
  return (
    <div data-toplayer="sheet" className="absolute inset-0">
      <Backdrop onDismiss={onDismiss} />
      <div
        data-toplayer-panel=""
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="absolute inset-y-0 right-0 flex w-72 max-w-full flex-col border-l border-border bg-popover p-4 text-popover-foreground shadow-md"
      >
        <h3 id={`${id}-title`} className="text-sm font-semibold">
          {title}
        </h3>
        <div className="mt-3 flex flex-col gap-2 text-xs text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

interface PopoverProps {
  trigger: ReactNode;
  children: ReactNode;
}

export function CellPopover({ trigger, children }: PopoverProps) {
  return (
    <div data-toplayer="popover" className="absolute inset-0">
      <div data-toplayer-trigger="" className="absolute left-4 top-4">
        {trigger}
      </div>
      <div
        data-toplayer-panel=""
        role="dialog"
        aria-label="Options"
        className="absolute left-4 top-16 w-52 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
      >
        {children}
      </div>
    </div>
  );
}
