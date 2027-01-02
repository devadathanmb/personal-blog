import { SITE, UI } from '~/config'
import { getFilteredPosts, getSortedPosts } from '~/utils/data'
import { getMarkdownPath, getPostPath, resolvePath } from '~/utils/path'

/** What is here, for language models: https://llmstxt.org */
export async function GET() {
  const toLine = (title: string, path: string, description?: string) =>
    `- [${title}](${new URL(path, SITE.website).href})${description ? `: ${description}` : ''}`

  const listPosts = async (collection: 'blog' | 'thoughts') =>
    getSortedPosts(await getFilteredPosts(collection))
      .filter(({ data }) => !data.redirect)
      .map((post) =>
        toLine(
          post.data.title,
          getMarkdownPath(getPostPath(post)),
          post.data.description
        )
      )

  const pages = UI.internalNavs
    .filter(({ path }) => path !== '/blog' && path !== '/thoughts')
    .map(({ path, title }) => toLine(title, resolvePath(path)))

  return new Response(
    [
      `# ${SITE.title}`,
      `> ${SITE.description}`,
      ['## Blog', '', ...(await listPosts('blog'))].join('\n'),
      ['## Thoughts', '', ...(await listPosts('thoughts'))].join('\n'),
      ['## Pages', '', ...pages].join('\n'),
      '',
    ].join('\n\n')
  )
}
