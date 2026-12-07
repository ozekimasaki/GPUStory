import { useState, type ReactNode } from 'react';
import { defineStory } from '../defineStory';
import { StoryPortal } from '../StoryPortal';
import { CellDialog, CellPopover, CellSheet } from '../../components/toplayer';

function TopLayerDemo() {
  return null;
}

function ButtonBase({ children, onClick, tone = 'default' }: { children: ReactNode; onClick?: () => void; tone?: 'default' | 'primary' | 'danger' }) {
  const cls =
    tone === 'primary'
      ? 'bg-primary text-primary-foreground'
      : tone === 'danger'
        ? 'bg-red-600 text-white'
        : 'border border-border bg-transparent text-foreground hover:bg-accent';
  return (
    <button type="button" onClick={onClick} className={`h-8 rounded-md px-3 text-xs font-medium ${cls}`}>
      {children}
    </button>
  );
}

function MenuItem({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      className={`flex w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent ${danger ? 'text-red-500 dark:text-red-400' : 'text-foreground'}`}
    >
      {children}
    </button>
  );
}

function InteractiveDialog() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <div className="flex h-full items-center justify-center">
        <ButtonBase onClick={() => setOpen(true)}>Open dialog</ButtonBase>
      </div>
      {open ? (
        <StoryPortal>
          <CellDialog
            title="Archive project"
            description="You can restore it later from settings."
            onDismiss={() => setOpen(false)}
            actions={
              <>
                <ButtonBase onClick={() => setOpen(false)}>Cancel</ButtonBase>
                <ButtonBase tone="primary" onClick={() => setOpen(false)}>
                  Archive
                </ButtonBase>
              </>
            }
          />
        </StoryPortal>
      ) : null}
    </>
  );
}

export const meta = defineStory({
  id: 'demo/toplayer',
  title: 'Top Layer',
  component: TopLayerDemo,
  tags: ['demo', 'toplayer'],
  height: 224,
  variants: [
    {
      id: 'dialog',
      label: 'Dialog',
      props: {},
      render: () => (
        <StoryPortal>
          <CellDialog
            title="Rename project"
            description="The new name appears in every workspace."
            actions={
              <>
                <ButtonBase>Cancel</ButtonBase>
                <ButtonBase tone="primary">Rename</ButtonBase>
              </>
            }
          />
        </StoryPortal>
      ),
    },
    {
      id: 'confirm',
      label: 'Confirm',
      props: {},
      render: () => (
        <StoryPortal>
          <CellDialog
            role="alertdialog"
            widthClass="w-64"
            title="Delete 3 items?"
            description="This action cannot be undone."
            actions={
              <>
                <ButtonBase>Cancel</ButtonBase>
                <ButtonBase tone="danger">Delete</ButtonBase>
              </>
            }
          />
        </StoryPortal>
      ),
    },
    {
      id: 'sheet',
      label: 'Sheet',
      props: {},
      render: () => (
        <StoryPortal>
          <CellSheet title="Filters">
            <label className="flex items-center gap-2">
              <input type="checkbox" defaultChecked /> Labeled
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" /> Unlabeled
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" /> Has comments
            </label>
          </CellSheet>
        </StoryPortal>
      ),
    },
    {
      id: 'popover',
      label: 'Popover',
      props: {},
      render: () => (
        <StoryPortal>
          <CellPopover trigger={<ButtonBase>Options</ButtonBase>}>
            <MenuItem>Duplicate</MenuItem>
            <MenuItem>Move to…</MenuItem>
            <MenuItem danger>Delete</MenuItem>
          </CellPopover>
        </StoryPortal>
      ),
    },
    {
      id: 'interactive',
      label: 'Interactive',
      props: {},
      render: () => <InteractiveDialog />,
    },
  ],
});
