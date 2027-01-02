import { SITE } from '~/config'
import { getFilteredPosts } from '~/utils/data'
import { formatDate } from '~/utils/datetime'
import { getPostPath } from '~/utils/path'
import { getMarkdown } from '~/utils/portable'

import type { APIRoute } from 'astro'
import type { CollectionEntry } from 'astro:content'

interface Props {
  post: CollectionEntry<'blog' | 'thoughts'>
}

export async function getMarkdownPages(collection: 'blog' | 'thoughts') {
  const posts = await getFilteredPosts(collection)
  return posts
    .filter((post) => !post.data.redirect)
    .map((post) => ({ params: { slug: post.id }, props: { post } }))
}

/** A post as Markdown, under its title and where it is from. */
export const renderMarkdownPage: APIRoute<Props> = async ({
  props: { post },
}) => {
  const { title, pubDate } = post.data
  const address = new URL(getPostPath(post), SITE.website).href
  return new Response(
    [
      `# ${title}`,
      `${SITE.author}, ${formatDate(pubDate)}. <${address}>`,
      await getMarkdown(post),
      '',
    ].join('\n\n')
  )
}
