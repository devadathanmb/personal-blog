import type { CollectionEntry } from 'astro:content'

export interface SeriesNavData {
  seriesName: string
  position: number
  total: number
  prevPost: CollectionEntry<'blog'> | null
  nextPost: CollectionEntry<'blog'> | null
}

function humanizeSlug(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Posts in a folder of their own are a series, such as `2025/postgres/1`. Null for
 * the others. */
export function getSeriesNavigation(
  currentPost: CollectionEntry<'blog'>,
  allPosts: CollectionEntry<'blog'>[]
): SeriesNavData | null {
  const segments = currentPost.id.split('/')
  if (segments.length < 3) return null

  const seriesKey = segments.slice(0, -1).join('/')
  const seriesDir = segments[segments.length - 2]
  if (!seriesDir) return null

  const seriesName = currentPost.data.series.trim() || humanizeSlug(seriesDir)

  const seriesPosts = allPosts
    .filter(
      (p) =>
        p.id.startsWith(seriesKey + '/') &&
        p.id.split('/').length === segments.length
    )
    .sort((a, b) => {
      const aOrder = a.data.order ?? Infinity
      const bOrder = b.data.order ?? Infinity
      if (aOrder !== bOrder) return aOrder - bOrder
      return a.data.pubDate.valueOf() - b.data.pubDate.valueOf()
    })

  const position = seriesPosts.findIndex((p) => p.id === currentPost.id)
  if (position === -1) return null

  return {
    seriesName,
    position: position + 1,
    total: seriesPosts.length,
    prevPost: seriesPosts[position - 1] ?? null,
    nextPost: seriesPosts[position + 1] ?? null,
  }
}

export interface AdjacentPosts<K extends 'blog' | 'thoughts'> {
  newerPost: CollectionEntry<K> | null
  olderPost: CollectionEntry<K> | null
}

/** Without posts that only redirect: they have no page here. */
export function getAdjacentPosts<K extends 'blog' | 'thoughts'>(
  currentPost: CollectionEntry<K>,
  allPosts: CollectionEntry<K>[]
): AdjacentPosts<K> {
  const sorted = [...allPosts]
    .filter((p) => !p.data.redirect || p.id === currentPost.id)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf())
  const idx = sorted.findIndex((p) => p.id === currentPost.id)
  if (idx === -1) return { newerPost: null, olderPost: null }

  return {
    newerPost: sorted[idx - 1] ?? null,
    olderPost: sorted[idx + 1] ?? null,
  }
}
