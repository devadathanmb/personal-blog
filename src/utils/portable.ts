// Posts for where the site's own pages don't reach: feed readers, and whoever asks for
// the Markdown.
import { createMarkdownProcessor } from '@astrojs/markdown-remark'
import { getImage } from 'astro:assets'

import { SITE } from '~/config'

import type { ImageMetadata } from 'astro'
import type { CollectionEntry } from 'astro:content'

type Post = CollectionEntry<'blog' | 'thoughts'>

const IMAGE_WIDTH = 1200

const images = import.meta.glob<{ default: ImageMetadata }>(
  '/src/assets/**/*.{png,jpg,jpeg,webp,avif,gif}'
)

const toAbsolute = (path: string) => new URL(path, SITE.website).href

async function getImageAddress(path: string) {
  const load = images[`/src/assets/${path}`]
  if (!load) throw new Error(`No picture at src/assets/${path}`)
  const { default: src } = await load()
  const width = Math.min(IMAGE_WIDTH, src.width)
  return toAbsolute((await getImage({ src, width })).src)
}

/** Without what is commented out, which was never meant to be read. Comments in code
    stay. */
const removeComments = (markdown: string) =>
  markdown.replace(
    /(^```[^]*?^```)|<!--[^]*?-->/gm,
    (_, code?: string) => code ?? ''
  )

/** A post's own Markdown, with addresses that work anywhere. */
export async function getMarkdown(post: Post): Promise<string> {
  const body = removeComments(post.body ?? '')
  const paths = new Set(
    [...body.matchAll(/\]\(@\/assets\/([^)\s]+)/g)].map(([, path]) => path!)
  )
  let markdown = body.trim()
  for (const path of paths)
    markdown = markdown.replaceAll(
      `](@/assets/${path}`,
      `](${await getImageAddress(path)}`
    )
  return markdown.replace(
    /\]\((\/[^)\s]*)/g,
    (_, path: string) => `](${toAbsolute(path)}`
  )
}

const processor = createMarkdownProcessor({ syntaxHighlight: false })

/** A post as plain HTML, without the site's buttons and styles. */
export async function getPlainHtml(post: Post): Promise<string> {
  const { code } = await (await processor).render(await getMarkdown(post))
  return code
}
