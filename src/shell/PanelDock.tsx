import { ChevronDown, MousePointerClick, SlidersHorizontal, Zap } from 'lucide-react';
import type { ReactNode } from 'react';

export type AddonTab = 'controls' | 'actions' | 'interactions' | `addon:${string}`;

interface PanelDockProps {
  open: boolean;
  tab: AddonTab;
  controlsCount: number;
  actionsCount: number;
  interactionsCount: number;
  /** addon API の panel。Storybook の manager panel と同じタブ列に並べる。 */
  addonTabs?: readonly { id: AddonTab; label: string }[];
  onSelect: (tab: AddonTab) => void;
  onToggle: () => void;
  children: ReactNode;
}

const BASE_TABS: readonly { id: 'controls' | 'actions' | 'interactions'; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
  { id: 'actions', label: 'Actions', icon: Zap },
  { id: 'interactions', label: 'Interactions', icon: MousePointerClick },
];

export function PanelDock({
  open,
  tab,
  controlsCount,
  actionsCount,
  interactionsCount,
  addonTabs = [],
  onSelect,
  onToggle,
  children,
}: PanelDockProps) {
  const counts = { controls: controlsCount, actions: actionsCount, interactions: interactionsCount };
  const labelFor = (id: AddonTab) => addonTabs.find((entry) => entry.id === id)?.label ?? id;
  return (
    <section aria-label="アドオンパネル" className="shrink-0 border-t border-border bg-background" data-testid="panel-dock">
      <div className="flex h-9 items-center gap-1 overflow-x-auto px-2" role="tablist" aria-label="パネル">
        {BASE_TABS.map(({ id, label, icon: Icon }) => {
          const active = open && tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`panel-tab-${id}`}
              onClick={() => onSelect(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium ${
                active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60'
              }`}
            >
              <Icon size={12} aria-hidden />
              {label}
              <span className="rounded-full bg-[light-dark(#e4e4e7,#3f3f46)] px-1.5 text-[10px] tabular-nums">
                {counts[id]}
              </span>
            </button>
          );
        })}
        {addonTabs.map(({ id, label }) => {
          const active = open && tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`panel-tab-${id}`}
              data-addon-panel={id.slice('addon:'.length)}
              onClick={() => onSelect(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium ${
                active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60'
              }`}
            >
              {label}
            </button>
          );
        })}
        <span className="flex-1" />
        <button
          type="button"
          data-testid="panel-toggle"
          aria-label={open ? 'パネルを折りたたむ' : 'パネルを開く'}
          aria-expanded={open}
          onClick={onToggle}
          className="rounded p-1 text-muted-foreground hover:bg-accent"
        >
          <ChevronDown size={13} aria-hidden className={open ? '' : 'rotate-180'} />
        </button>
      </div>
      {open && (
        <div
          role="tabpanel"
          aria-label={labelFor(tab)}
          data-testid="panel-body"
          className="h-64 overflow-hidden border-t border-border"
        >
          {children}
        </div>
      )}
    </section>
  );
}
