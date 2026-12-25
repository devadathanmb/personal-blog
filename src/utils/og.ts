/**
 * Name (without extension) of the preview card for a page, from its path such as
 * `blog/2024/cs50`. The card generator and the page's `<head>` must agree on it.
 *
 * Usually the last segment. Posts in a series are often just numbered, so theirs
 * carries the whole path: `blog/2025/postgres/1` becomes `2025-postgres-1`.
 */
export function getOgImageName(path: string): string {
  const segments = path.split('/').filter(Boolean)
  return segments.length > 3
    ? segments.slice(1).join('-')
    : (segments.at(-1) ?? '')
}
