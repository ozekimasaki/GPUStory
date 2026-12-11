/**
 * story id の検証。レジストリ上の id は `glisse/button` のように '/' 区切りで、
 * そのままパスの一部（スナップショット置き場・書き出し先）に使う。
 * `..`・空の区切り・パス区切り以外の記号を拒否して、ディレクトリ脱出を防ぐ。
 *
 * ブラウザ側（snapshot の正規化）と共有するため実装は src/export/storyId.ts に置く。
 */
export { isStoryId } from '../src/export/storyId.ts';
