import { mainConfig } from './mainConfig.ts';
import {
  buildStoryHrefs,
  fetchRefIndex,
  refHref,
  refsFromConfig,
  refsWithAdhoc,
  type RefIndexEntry,
  type RemoteRef,
  type StoryHrefs,
} from './refsPure.ts';

export type { RefIndexEntry, RemoteRef, StoryHrefs };
export { refHref };

/** main config の refs（configuredRefs）に一時 ref を足した一覧。 */
export function resolveRefs(search: string): RemoteRef[] {
  return refsWithAdhoc(refsFromConfig(mainConfig.refs ?? {}), search);
}

/** ref 先 index.json を読み、composition 用エントリを返す。 */
export async function loadRefIndex(
  search: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ refs: RemoteRef[]; entries: RefIndexEntry[]; errors: string[] }> {
  const refs = resolveRefs(search);
  const { entries, errors } = await fetchRefIndex(refs, fetchImpl);
  return { refs, entries, errors };
}

/** 現在の base path を使った story/docs href。 */
export function getStoryHrefs(input: {
  id: string;
  type?: 'story' | 'docs';
  args?: string;
  globals?: string;
  base?: string;
  origin?: string;
}): StoryHrefs {
  return buildStoryHrefs({
    ...input,
    base: input.base ?? mainConfig.base ?? '/',
    origin: input.origin ?? (typeof window === 'undefined' ? 'http://localhost' : window.location.origin),
  });
}