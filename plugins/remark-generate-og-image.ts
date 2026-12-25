import { basename, dirname, relative, resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'

import { decode } from 'html-entities'
import satori from 'satori'
import sharp from 'sharp'
import chalk from 'chalk'

import { formatDate, getCurrentFormattedTime } from '../src/utils/datetime'
import { getFeature } from '../src/utils/features'
import { checkFileExistsInDir } from '../src/utils/fs'
import { getOgImageName } from '../src/utils/og'
import { ogImageMarkup } from './og-template/markup'
import backgroundBase64 from './og-template/base64'
import { FEATURES, SITE } from '../src/config'

import type { RemarkPlugin } from '@astrojs/markdown-remark'
import type { SatoriOptions } from 'satori'
import type { html } from 'satori-html'
import type { OgBgType } from '../src/types'

const Inter = readFileSync('plugins/og-template/Inter-Regular-24pt.ttf')
const InterBold = readFileSync('plugins/og-template/Inter-Bold.ttf')

const satoriOptions: SatoriOptions = {
  // debug: true,
  width: 1200,
  height: 630,
  fonts: [
    {
      name: 'Inter',
      weight: 400,
      style: 'normal',
      data: Inter,
    },
    {
      name: 'Inter',
      weight: 700,
      style: 'normal',
      data: InterBold,
    },
  ],
}

/**
 * Recursively unescapes HTML entities in a given virtual DOM node's children.
 *
 * Fix accidental HTML entity escaping in 'satori-html'.
 * @see https://github.com/natemoo-re/satori-html/issues/20#issuecomment-1999332693
 */
function unescapeHTML(node: ReturnType<typeof html>) {
  const children = node?.props?.children
  if (!children) {
    return
  } else if (Array.isArray(children)) {
    for (const n of children) {
      unescapeHTML(n)
    }
  } else if (typeof children === 'object') {
    unescapeHTML(children)
  } else if (typeof children === 'string') {
    node.props.children = decode(children)
  }
}

/**
 * Generates an Open Graph image and writes it to the specified output file.
 */
export async function generateOgImage(
  authorOrBrand: string,
  title: string,
  bgType: OgBgType,
  output: string,
  meta: string = new URL(SITE.website).hostname
) {
  await mkdir(dirname(output), { recursive: true })

  console.log(
    `${chalk.black(getCurrentFormattedTime())} ${chalk.green(`Generating ${output}...`)}`
  )

  try {
    const node = ogImageMarkup(authorOrBrand, title, bgType, meta)
    unescapeHTML(node)

    const svg = await satori(node, satoriOptions)

    const compressedPngBuffer = await sharp(Buffer.from(svg))
      .png({
        compressionLevel: 9,
        quality: 100,
      })
      .toBuffer()

    writeFileSync(output, compressedPngBuffer)
  } catch (e) {
    console.error(
      `${chalk.black(getCurrentFormattedTime())} ${chalk.red(`[ERROR] Failed to generate og image for '${basename(output)}'.`)}`
    )
    throw e
  }
}

/**
 * The path a source file is served at: `src/content/blog/2024/cs50.md` and
 * `src/pages/blog/index.mdx` become `blog/2024/cs50` and `blog`.
 */
function getPagePath(file: string): string {
  return relative(resolve('src'), resolve(file))
    .replaceAll('\\', '/')
    .replace(/^(content|pages)\//, '')
    .replace(/(\/index)?\.mdx?$/, '')
}

/**
 * Used to generate {@link https://ogp.me/ Open Graph} images.
 *
 * @see https://github.com/vfile/vfile
 */
const remarkGenerateOgImage: RemarkPlugin = () => {
  // get config
  const config = getFeature(FEATURES.ogImage)
  if (!config) return

  const { authorOrBrand, fallbackTitle, fallbackBgType } = config

  return async (_tree, file) => {
    // regenerate fallback
    if (!checkFileExistsInDir('public/og-images', 'og-image.png')) {
      await generateOgImage(
        authorOrBrand,
        fallbackTitle,
        fallbackBgType,
        'public/og-images/og-image.png'
      )
    }

    // check filename
    if (!/\.mdx?$/.test(file.path ?? '')) return

    const frontmatter = file.data.astro?.frontmatter
    if (!frontmatter) return

    // check draft & redirect
    if (frontmatter.draft || frontmatter.redirect) return

    // check if it need to be skipped
    const { title, ogImage } = frontmatter
    if (!title?.trim()) return
    if (ogImage === false) return

    // check if it has been generated
    const nameWithoutExt = getOgImageName(getPagePath(file.path))
    if (checkFileExistsInDir('public/og-images', `${nameWithoutExt}.png`))
      return

    // check if it has been assigned & actually exists
    if (ogImage && ogImage !== true) {
      if (checkFileExistsInDir('public/og-images', basename(ogImage))) return
      console.warn(
        `${chalk.black(getCurrentFormattedTime())} ${chalk.yellow(`[WARN] The '${ogImage}' specified in '${file.path}' was not found.`)}\n  ${chalk.bold('Hint:')} Ensure the file exists in the ${chalk.cyan('public/og-images/')} directory.`
      )
      return
    }

    // get bgType — fall back if the resolved type has no static background image
    const pageOgBgType = frontmatter.bgType
    const bgType =
      pageOgBgType && backgroundBase64[pageOgBgType as OgBgType]
        ? (pageOgBgType as OgBgType)
        : fallbackBgType

    // meta line: domain · date · reading time (posts only)
    const { pubDate, minutesRead } = frontmatter
    const meta = [
      new URL(SITE.website).hostname,
      pubDate && formatDate(new Date(pubDate)),
      pubDate &&
        typeof minutesRead === 'number' &&
        minutesRead > 0 &&
        `${minutesRead} min read`,
    ]
      .filter(Boolean)
      .join('  ·  ')

    // generate og images
    await generateOgImage(
      authorOrBrand,
      title.trim(),
      bgType,
      `public/og-images/${nameWithoutExt}.png`,
      meta
    )
  }
}

export default remarkGenerateOgImage
