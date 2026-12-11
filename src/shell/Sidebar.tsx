import { useMemo, useState, type RefObject } from 'react';
import { ChevronDown, ChevronRight, Clock3, Search, X } from 'lucide-react';
import type { StoryIndexEntry } from '../stories/storyIndex';
import { refHref, type RefIndexEntry } from '../stories/refs';
import {
  buildStoryTree,
  filterStoryIndex,
  filterStoryIndexByTag,
  entryKey,
  type NavGroup,
  type NavSort,
} from '../stories/nav';

interface SidebarProps {
  entries: readonly StoryIndexEntry[];
  refEntries?: readonly RefIndexEntry[];
  focus: { storyId: string; variantId: string } | null;
  tags: readonly string[];
  recent: readonly string[];
  collapsed: readonly string[];
  sort: NavSort;
  tag: string | null;
  onSelect: (entry: StoryIndexEntry) => void;
  onToggleGroup: (id: string) => void;
  onSort: (sort: NavSort) => void;
  onTag: (tag: string | null) => void;
  onClearRecent: () => void;
  onClose: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
}

const buttonBase =
  'flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-[light-dark(#3f3f46,#d4d4d8)] hover:bg-[light-dark(#f4f4f5,#27272a)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[light-dark(#a1a1aa,#52525b)]';

function isFocused(entry: StoryIndexEntry, focus: SidebarProps['focus']): boolean {
  return !!focus && focus.storyId === entry.storyId && focus.variantId === entry.variantId;
}

function EntryButton({
  entry,
  focus,
  onSelect,
  depth,
}: {
  entry: StoryIndexEntry;
  focus: SidebarProps['focus'];
  onSelect: (entry: StoryIndexEntry) => void;
  depth: number;
}) {
  const active = isFocused(entry, focus);
  return (
    <button
      type="button"
      data-testid="sidebar-entry"
      data-entry-id={entry.id}
      data-entry-key={entryKey(entry)}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(entry)}
      className={`${buttonBase} ${active ? 'bg-[light-dark(#e4e4e7,#3f3f46)] font-medium text-[light-dark(#18181b,#fafafa)]' : ''}`}
      style={{ paddingLeft: 8 + depth * 12 }}
    >
      <span className="min-w-0 flex-1 truncate">{entry.name}</span>
    </button>
  );
}

function Group({
  group,
  focus,
  collapsed,
  onToggle,
  onSelect,
  depth,
}: {
  group: NavGroup;
  focus: SidebarProps['focus'];
  collapsed: readonly string[];
  onToggle: (id: string) => void;
  onSelect: (entry: StoryIndexEntry) => void;
  depth: number;
}) {
  const open = !collapsed.includes(group.id);
  const count = countEntries(group);
  return (
    <div data-group-id={group.id}>
      <button
        type="button"
        data-testid="sidebar-group"
        data-group-id={group.id}
        aria-expanded={open}
        onClick={() => onToggle(group.id)}
        className={`${buttonBase} font-medium`}
        style={{ paddingLeft: 6 + depth * 12 }}
      >
        {open ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        <span className="text-[10px] tabular-nums text-[light-dark(#a1a1aa,#71717a)]">{count}</span>
      </button>
      {open && (
        <div>
          {group.groups.map((child) => (
            <Group
              key={child.id}
              group={child}
              focus={focus}
              collapsed={collapsed}
              onToggle={onToggle}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
          {group.entries.map((entry) => (
            <EntryButton key={entry.id} entry={entry} focus={focus} onSelect={onSelect} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function countEntries(group: NavGroup): number {
  let n = group.entries.length;
  for (const child of group.groups) n += countEntries(child);
  return n;
}

export function Sidebar({
  entries,
  refEntries = [],
  focus,
  tags,
  recent,
  collapsed,
  sort,
  tag,
  onSelect,
  onToggleGroup,
  onSort,
  onTag,
  onClearRecent,
  onClose,
  searchRef,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const visible = useMemo(
    () => filterStoryIndex(filterStoryIndexByTag(entries, tag), search),
    [entries, tag, search],
  );
  const tree = useMemo(() => buildStoryTree(visible, sort), [visible, sort]);
  const recentEntries = useMemo(() => {
    const byKey = new Map(entries.map((entry) => [entryKey(entry), entry]));
    return recent.map((key) => byKey.get(key)).filter((entry): entry is StoryIndexEntry => !!entry);
  }, [entries, recent]);
  const searching = search.trim().length > 0;

  return (
    <aside
      data-testid="sidebar"
      aria-label="ストーリー一覧"
      className="fixed bottom-8 left-0 top-12 z-10 flex w-[260px] flex-col border-r bg-[light-dark(#ffffff,#111113)]"
      style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
    >
      <div className="flex items-center gap-1 border-b px-2 py-2" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
        <div className="relative min-w-0 flex-1">
          <Search
            size={13}
            aria-hidden
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[light-dark(#71717a,#a1a1aa)]"
          />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && visible.length > 0) onSelect(visible[0]);
              if (e.key === 'Escape') {
                e.stopPropagation();
                setSearch('');
              }
            }}
            placeholder="Find stories"
            aria-label="ストーリーを検索"
            data-testid="sidebar-search"
            className="h-7 w-full rounded-md border bg-transparent pl-7 pr-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[light-dark(#a1a1aa,#52525b)]"
            style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="一覧を閉じる"
          title="一覧を閉じる"
          data-testid="sidebar-close"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[light-dark(#71717a,#a1a1aa)] hover:bg-[light-dark(#f4f4f5,#27272a)]"
        >
          <X size={14} aria-hidden />
        </button>
      </div>

      <div className="flex gap-1 border-b px-2 py-1.5" style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}>
        <select
          aria-label="タグで絞り込む"
          data-testid="sidebar-tag"
          value={tag ?? ''}
          onChange={(e) => onTag(e.target.value || null)}
          className="h-6 min-w-0 flex-1 rounded border bg-transparent px-1 text-[11px] outline-none"
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <option value="">All tags</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="並び順"
          data-testid="sidebar-sort"
          value={sort}
          onChange={(e) => onSort(e.target.value === 'defined' ? 'defined' : 'alpha')}
          className="h-6 w-24 shrink-0 rounded border bg-transparent px-1 text-[11px] outline-none"
          style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        >
          <option value="alpha">A–Z</option>
          <option value="defined">定義順</option>
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {!searching && refEntries.length > 0 && (
          <section data-testid="sidebar-refs" className="mb-2">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[light-dark(#a1a1aa,#71717a)]">
              Refs
            </div>
            {refEntries.map((entry) => (
              <a
                key={entry.id}
                href={refHref(entry)}
                target="_blank"
                rel="noreferrer"
                data-testid="sidebar-ref-entry"
                data-ref-id={entry.refId}
                data-entry-id={entry.id}
                className={buttonBase}
                title={`${entry.refTitle}: ${entry.title}`}
              >
                <span className="min-w-0 flex-1 truncate">
                  {entry.refTitle} / {entry.title} / {entry.name}
                </span>
              </a>
            ))}
          </section>
        )}
        {!searching && recentEntries.length > 0 && (
          <section data-testid="sidebar-recent" className="mb-2">
            <div className="flex items-center gap-1 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[light-dark(#a1a1aa,#71717a)]">
              <Clock3 size={11} aria-hidden />
              <span className="flex-1">最近見たもの</span>
              <button
                type="button"
                onClick={onClearRecent}
                className="rounded px-1 text-[10px] font-normal normal-case hover:bg-[light-dark(#f4f4f5,#27272a)]"
              >
                クリア
              </button>
            </div>
            {recentEntries.map((entry) => (
              <EntryButton key={entry.id} entry={entry} focus={focus} onSelect={onSelect} depth={0} />
            ))}
          </section>
        )}
        {visible.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-[light-dark(#a1a1aa,#71717a)]">該当する story がありません</p>
        ) : searching ? (
          visible.map((entry) => (
            <EntryButton key={entry.id} entry={entry} focus={focus} onSelect={onSelect} depth={0} />
          ))
        ) : (
          tree.groups.map((group) => (
            <Group
              key={group.id}
              group={group}
              focus={focus}
              collapsed={collapsed}
              onToggle={onToggleGroup}
              onSelect={onSelect}
              depth={0}
            />
          ))
        )}
      </div>

      <div
        className="border-t px-3 py-1.5 text-[10px] tabular-nums text-[light-dark(#71717a,#a1a1aa)]"
        style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
        data-testid="sidebar-count"
      >
        {visible.length} / {entries.length} stories
      </div>
    </aside>
  );
}
