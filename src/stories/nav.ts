import type { StoryIndexEntry } from './storyIndex';

export type NavSort = 'alpha' | 'defined';

export interface NavGroup {
  /** title の各セグメントを連結した安定 id。 */
  id: string;
  label: string;
  groups: NavGroup[];
  entries: StoryIndexEntry[];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function titleSegments(title: string): string[] {
  const parts = title.split('/').map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 ? parts : [title.trim() || 'Stories'];
}

/** title のスラッシュ階層でグループ化する。並びは指定された sort に従う。 */
export function buildStoryTree(entries: readonly StoryIndexEntry[], sort: NavSort = 'alpha'): NavGroup {
  const root: NavGroup = { id: '', label: '', groups: [], entries: [] };
  const byId = new Map<string, NavGroup>();
  for (const entry of entries) {
    let parent = root;
    let path = '';
    for (const segment of titleSegments(entry.title)) {
      path = path ? `${path}/${segment}` : segment;
      let group = byId.get(path);
      if (!group) {
        group = { id: path, label: segment, groups: [], entries: [] };
        byId.set(path, group);
        parent.groups.push(group);
      }
      parent = group;
    }
    parent.entries.push(entry);
  }
  sortGroup(root, sort);
  return root;
}

function sortGroup(group: NavGroup, sort: NavSort): void {
  if (sort === 'alpha') {
    group.groups.sort((a, b) => collator.compare(a.label, b.label));
    group.entries.sort((a, b) => collator.compare(a.name, b.name));
  }
  for (const child of group.groups) sortGroup(child, sort);
}

/** サイドバー検索。title / variant name / id / tag を対象にする。 */
export function filterStoryIndex(
  entries: readonly StoryIndexEntry[],
  query: string,
): StoryIndexEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter((entry) => {
    const hay = `${entry.title} ${entry.name} ${entry.id} ${entry.tags.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function filterStoryIndexByTag(
  entries: readonly StoryIndexEntry[],
  tag: string | null,
): StoryIndexEntry[] {
  if (!tag) return [...entries];
  return entries.filter((entry) => entry.tags.includes(tag));
}

/** focus から前後の entry を返す。端では null（循環しない）。 */
export function adjacentEntry(
  entries: readonly StoryIndexEntry[],
  focus: { storyId: string; variantId: string } | null,
  delta: -1 | 1,
): StoryIndexEntry | null {
  if (entries.length === 0) return null;
  if (!focus) return delta > 0 ? entries[0] : entries[entries.length - 1];
  const at = entries.findIndex((e) => e.storyId === focus.storyId && e.variantId === focus.variantId);
  if (at === -1) return delta > 0 ? entries[0] : entries[entries.length - 1];
  const next = at + delta;
  return next >= 0 && next < entries.length ? entries[next] : null;
}

export function entryKey(entry: Pick<StoryIndexEntry, 'storyId' | 'variantId'>): string {
  return `${entry.storyId}/${entry.variantId}`;
}

export function indexTagList(entries: readonly StoryIndexEntry[]): string[] {
  const set = new Set<string>();
  for (const entry of entries) for (const tag of entry.tags) set.add(tag);
  return [...set].sort((a, b) => collator.compare(a, b));
}

export interface SidebarState {
  recent: string[];
  collapsed: string[];
  sort: NavSort;
}

export const SIDEBAR_STATE_KEY = 'storycanvas.sidebar.v1';
export const MAX_RECENT = 8;

const EMPTY_STATE: SidebarState = { recent: [], collapsed: [], sort: 'alpha' };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

export function loadSidebarState(): SidebarState {
  try {
    const raw = localStorage.getItem(SIDEBAR_STATE_KEY);
    if (!raw) return { ...EMPTY_STATE };
    const parsed = JSON.parse(raw) as Partial<SidebarState>;
    return {
      recent: isStringArray(parsed.recent) ? parsed.recent.slice(0, MAX_RECENT) : [],
      collapsed: isStringArray(parsed.collapsed) ? parsed.collapsed : [],
      sort: parsed.sort === 'defined' ? 'defined' : 'alpha',
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function saveSidebarState(state: SidebarState): void {
  try {
    localStorage.setItem(
      SIDEBAR_STATE_KEY,
      JSON.stringify({ ...state, recent: state.recent.slice(0, MAX_RECENT) }),
    );
  } catch {
    // storage 不可でもセッション内では効く
  }
}

export function pushRecent(recent: readonly string[], key: string): string[] {
  return [key, ...recent.filter((k) => k !== key)].slice(0, MAX_RECENT);
}
