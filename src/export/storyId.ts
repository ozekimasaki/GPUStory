/**
 * story ID の共通検証。
 *
 * registry の ID は `glisse/button` のように `/` 区切りのセグメントを持つ。
 * パスへ書く側（scaffold / export / snapshot）はセグメント単位で検証する。
 */
export function isStoryId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) return false;
  return value.split('/').every(
    (part) =>
      part.length > 0 &&
      part.length <= 120 &&
      part !== '.' &&
      part !== '..' &&
      /^[A-Za-z0-9._-]+$/.test(part),
  );
}
