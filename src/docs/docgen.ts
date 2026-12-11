import docgen from 'virtual:sc-docgen';
import type { DocgenComponent } from 'virtual:sc-docgen';
import type { StoryMeta } from '../stories/types';

export type { DocgenComponent };

/** コンポーネント参照の名前で react-docgen の結果を引く。 */
export function docgenFor(meta: StoryMeta): DocgenComponent | null {
  const component = meta.component as { displayName?: string; name?: string } | undefined;
  const name = component?.displayName || component?.name;
  if (!name) return null;
  return docgen[name] ?? null;
}

export function docgenByName(name: string): DocgenComponent | null {
  return docgen[name] ?? null;
}

/** docgen 済みコンポーネント名の一覧（検証用）。 */
export function docgenNames(): string[] {
  return Object.keys(docgen).sort();
}
