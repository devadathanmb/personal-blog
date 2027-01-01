import type { MarkdownHeading } from 'astro'

export interface TocHeading extends MarkdownHeading {
  children: TocHeading[]
}

/** Puts a heading under the last one above its level. A level that was skipped
 *  becomes an empty entry, so that the indent still matches the level. */
function injectChild(items: TocHeading[], item: TocHeading): void {
  const lastItem = items.at(-1)

  if (!lastItem || lastItem.depth >= item.depth) {
    items.push(item)
  } else {
    const depthDiff = item.depth - lastItem.depth

    if (depthDiff > 1) {
      let currentDepth = lastItem.depth + 1
      let currentItems = lastItem.children

      while (currentDepth < item.depth) {
        const fillerItem: TocHeading = {
          depth: currentDepth,
          children: [],
          slug: '',
          text: '',
        }
        currentItems.push(fillerItem)
        currentItems = fillerItem.children
        currentDepth++
      }

      currentItems.push(item)
    } else {
      injectChild(lastItem.children, item)
      return
    }
  }
}

/** The contents of a post as a tree: its headings from level 2 to 5. */
export function generateToc(headings: readonly MarkdownHeading[]) {
  const toc: TocHeading[] = []
  for (const heading of headings)
    if (heading.depth >= 2 && heading.depth <= 5)
      injectChild(toc, { ...heading, children: [] })
  return toc
}
