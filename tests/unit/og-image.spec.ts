import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import { generateOgImage } from '../../plugins/remark-generate-og-image'

/** Share of pixels bright enough to be the logo or title, not the background. */
async function brightShare(
  file: string,
  region: { left: number; top: number; width: number; height: number }
) {
  const pixels = await sharp(file).extract(region).greyscale().raw().toBuffer()
  return pixels.filter((value) => value > 200).length / pixels.length
}

// The build succeeds even when Satori draws nothing but the background, and
// committed images hide it until the next new post.
test('preview cards show the logo and title over the background', async () => {
  const file = test.info().outputPath('card.png')
  await generateOgImage('Author', 'A title to look for', 'dot', file)

  const { width, height } = await sharp(file).metadata()
  expect([width, height]).toEqual([1200, 630])

  const logo = { left: 70, top: 220, width: 115, height: 90 }
  const title = { left: 200, top: 280, width: 520, height: 80 }
  expect(await brightShare(file, logo)).toBeGreaterThan(0.02)
  expect(await brightShare(file, title)).toBeGreaterThan(0.05)
})
