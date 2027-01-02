import rss from '@astrojs/rss'

import { SITE } from '~/config'
import { getFilteredPosts, getSortedPosts } from '~/utils/data'
import { getPostPath, withBasePath } from '~/utils/path'
import { getPlainHtml } from '~/utils/portable'

export async function GET() {
  const posts = getSortedPosts([
    ...(await getFilteredPosts('blog')),
    ...(await getFilteredPosts('thoughts')),
  ])

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: SITE.website,
    customData: `
      <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
      <image>
        <title>${SITE.title}</title>
        <url>${new URL(withBasePath('/icon-512.png'), SITE.website)}</url>
        <link>${SITE.website}</link>
      </image>`,

    items: await Promise.all(
      posts.map(async (post) => ({
        title: post.data.title,
        link: post.data.redirect || getPostPath(post),
        pubDate: post.data.pubDate,
        description: post.data.description,
        author: SITE.author,
        content: post.data.redirect ? undefined : await getPlainHtml(post),
      }))
    ),

    stylesheet: withBasePath('/rss-styles.xsl'),
  })
}
