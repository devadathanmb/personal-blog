import { basename, dirname, relative, resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'

import satori from 'satori'
import sharp from 'sharp'
import chalk from 'chalk'

import { formatDate, getCurrentFormattedTime } from '../src/utils/datetime'
import { checkFileExistsInDir } from '../src/utils/fs'
import { getOgImageName } from '../src/utils/og'
import { ogImageMarkup } from './og-template/markup'
import { HEIGHT, WIDTH, paintSky } from './og-template/sky'
import { SITE } from '../src/config'

import type { RemarkPlugin } from '@astrojs/markdown-remark'
import type { SatoriOptions } from 'satori'
import type { Card } from './og-template/markup'

const DIRECTORY = 'public/og-images'

const Inter = readFileSync('plugins/og-template/Inter-Regular-24pt.ttf')
const InterBold = readFileSync('plugins/og-template/Inter-Bold.ttf')

const satoriOptions: SatoriOptions = {
  width: WIDTH,
  height: HEIGHT,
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

/** Draws the preview card of a page, under the sky at a moment. */
export async function drawCard(card: Card, output: string, at: Date) {
  await mkdir(dirname(output), { recursive: true })

  console.log(
    `${chalk.black(getCurrentFormattedTime())} ${chalk.green(`Generating ${output}...`)}`
  )

  try {
    const words = await satori(ogImageMarkup(card), satoriOptions)

    const compressedPngBuffer = await sharp(paintSky(at), {
      raw: { width: WIDTH, height: HEIGHT, channels: 3 },
    })
      .composite([{ input: Buffer.from(words) }])
      // In full color: a palette leaves smudges in the sky.
      .png({ compressionLevel: 9 })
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
 * Draws the two cards of a page that are not there yet: a sunset, and the stars over
 * home on the night of `date`. The Worker picks one when the page is shared
 * (worker/cards.ts). Drawn once, and kept after that.
 */
async function generateCards(name: string, card: Card, date = '2027-01-01') {
  const skies = [
    [DIRECTORY, '2027-01-01T18:16'],
    [`${DIRECTORY}/night`, `${date}T21:30`],
  ] as const
  for (const [directory, time] of skies) {
    if (checkFileExistsInDir(directory, `${name}.png`)) continue
    await drawCard(
      card,
      `${directory}/${name}.png`,
      new Date(`${time}:00+05:30`)
    )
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

const remarkGenerateOgImage: RemarkPlugin = () => {
  return async (_tree, file) => {
    // The card of pages without one of their own.
    await generateCards('og-image', {
      title: SITE.author,
      intro: [
        'A backend engineer in Kerala, India.',
        'I write things down here before they fade.',
      ],
    })

    if (!/\.mdx?$/.test(file.path ?? '')) return

    const frontmatter = file.data.astro?.frontmatter
    if (!frontmatter) return

    if (frontmatter.draft || frontmatter.redirect) return

    const { title, ogImage } = frontmatter
    if (!title?.trim()) return
    if (ogImage === false) return

    if (ogImage && ogImage !== true) {
      if (checkFileExistsInDir('public/og-images', basename(ogImage))) return
      console.warn(
        `${chalk.black(getCurrentFormattedTime())} ${chalk.yellow(`[WARN] The '${ogImage}' specified in '${file.path}' was not found.`)}\n  ${chalk.bold('Hint:')} Ensure the file exists in the ${chalk.cyan('public/og-images/')} directory.`
      )
      return
    }

    const published = frontmatter.pubDate && new Date(frontmatter.pubDate)
    await generateCards(
      getOgImageName(getPagePath(file.path)),
      {
        title: title.trim(),
        meta: [SITE.author, published && formatDate(published)]
          .filter(Boolean)
          .join('  ·  '),
      },
      published?.toLocaleDateString('en-CA', { timeZone: SITE.timezone })
    )
  }
}

export default remarkGenerateOgImage
