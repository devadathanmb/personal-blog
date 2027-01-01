import { getCollection } from 'astro:content'

import type { CollectionEntry } from 'astro:content'

/** `minutesRead` in a post's frontmatter: false for none, a number to set it. */
export function getMinutesRead(
  minutesRead: number | boolean,
  computedMinutesRead: number
) {
  return minutesRead === false
    ? 0
    : typeof minutesRead === 'number' && minutesRead > 0
      ? minutesRead
      : computedMinutesRead
}

/** Without drafts in production. `pnpm look` builds with them. */
export async function getFilteredPosts<K extends 'blog' | 'thoughts'>(
  collection: K
): Promise<CollectionEntry<K>[]> {
  return await getCollection(
    collection,
    ({ data }) => import.meta.env.DEV || !!process.env.DRAFTS || !data.draft
  )
}

/** Newest first. */
export function getSortedPosts<K extends 'blog' | 'thoughts'>(
  posts: CollectionEntry<K>[]
): CollectionEntry<K>[] {
  return posts.toSorted(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  )
}
