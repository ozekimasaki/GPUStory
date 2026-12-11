import type { RefConfig } from '../storybook/config.ts';

export interface RemoteRef {
  id: string;
  title: string;
  url: string;
  expanded: boolean;
}

export interface RefIndexEntry {
  refId: string;
  refTitle: string;
  url: string;
  /** 参照先 index の id。 */
  remoteId: string;
  /** sidebar 内で衝突しない id。 */
  id: string;
  title: string;
  name: string;
  type: 'story' | 'docs';
}

interface RawIndex {
  v?: number;
  entries?: Record<string, { id?: string; title?: string; name?: string; type?: string }>;
}

export function refsFromConfig(refs: Record<string, RefConfig>): RemoteRef[] {
  return Object.entries(refs).map(([id, ref]) => ({
    id,
    title: ref.title ?? id,
    url: ref.url,
    expanded: ref.expanded !== false,
  }));
}

/**
 * main config の refs に、`?refs=<url[,url]>` の一時 ref を足す。
 * Composition の動作確認やプレビュー用の拡張で、Storybook 本体にはない。
 */
export function refsWithAdhoc(configRefs: readonly RemoteRef[], search: string): RemoteRef[] {
  const refs = [...configRefs];
  const adhoc = new URLSearchParams(search).get('refs');
  if (!adhoc) return refs;
  const urls = adhoc
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  for (const [index, url] of urls.entries()) {
    if (refs.some((ref) => ref.url === url)) continue;
    refs.push({ id: `url${index === 0 ? '' : index + 1}`, title: `Ref ${index + 1}`, url, expanded: true });
  }
  return refs;
}

function normalizeUrl(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

/** ref 先の `index.json` を読み、composition 用のエントリへ平坦化する。 */
export async function fetchRefIndex(
  refs: readonly RemoteRef[],
  fetchImpl: typeof fetch,
): Promise<{ entries: RefIndexEntry[]; errors: string[] }> {
  const entries: RefIndexEntry[] = [];
  const errors: string[] = [];
  await Promise.all(
    refs.map(async (ref) => {
      try {
        const response = await fetchImpl(`${normalizeUrl(ref.url)}index.json`, { cache: 'no-store' });
        if (!response.ok) {
          errors.push(`${ref.id}: HTTP ${response.status}`);
          return;
        }
        const data = (await response.json()) as RawIndex;
        for (const [remoteId, entry] of Object.entries(data.entries ?? {})) {
          if (!entry || (entry.type !== 'story' && entry.type !== 'docs')) continue;
          entries.push({
            refId: ref.id,
            refTitle: ref.title,
            url: ref.url,
            remoteId,
            id: `${ref.id}/${remoteId}`,
            title: entry.title ?? remoteId,
            name: entry.name ?? remoteId,
            type: entry.type,
          });
        }
      } catch (error) {
        errors.push(`${ref.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );
  entries.sort((a, b) => a.id.localeCompare(b.id));
  return { entries, errors };
}

export function refHref(entry: Pick<RefIndexEntry, 'url' | 'type' | 'remoteId'>): string {
  return `${normalizeUrl(entry.url)}?path=/${entry.type}/${entry.remoteId}`;
}

export interface StoryHrefs {
  storyHref: string;
  iframeHref: string;
  docsHref: string;
}

/** Storybook manager-api の `getStoryHrefs` 相当。base path を保った URL を返す。 */
export function buildStoryHrefs(input: {
  id: string;
  type?: 'story' | 'docs';
  args?: string;
  globals?: string;
  base: string;
  origin: string;
}): StoryHrefs {
  const root = new URL(input.base, input.origin).toString();
  const extra = [input.args ? `args=${input.args}` : null, input.globals ? `globals=${input.globals}` : null]
    .filter(Boolean)
    .join('&');
  const query = (path: string) => `${root}?path=/${path}${extra ? `&${extra}` : ''}`;
  const docsId = input.type === 'docs' ? input.id : `${input.id.replace(/--[^-]+$/, '')}--docs`;
  return {
    storyHref: query(`story/${input.id}`),
    iframeHref: `${query(`story/${input.id}`)}&iframe=1`,
    docsHref: query(`docs/${docsId}`),
  };
}