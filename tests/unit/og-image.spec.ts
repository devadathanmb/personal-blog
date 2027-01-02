import { readFileSync, statSync } from 'node:fs'

import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import { drawCard } from '../../plugins/remark-generate-og-image'

interface Region {
  left: number
  top: number
  width: number
  height: number
}

/** Share of pixels bright enough to be words or the logo, not the background. */
async function brightShare(file: string, region: Region, least = 200) {
  const pixels = await sharp(file).extract(region).greyscale().raw().toBuffer()
  return pixels.filter((value) => value > least).length / pixels.length
}

/** Average red and blue of a part of the card. */
async function colorOf(file: string, region: Region) {
  // `stats` looks at what it was given, before any cropping.
  const part = await sharp(file).extract(region).toBuffer()
  const { channels } = await sharp(part).stats()
  return { red: channels[0]!.mean, blue: channels[2]!.mean }
}

const skies = {
  sunset: new Date('2027-01-01T18:16:00+05:30'),
  night: new Date('2027-01-01T21:30:00+05:30'),
}

// The build succeeds even when Satori draws nothing but the background, and
// committed images hide it until the next new post.
for (const [name, at] of Object.entries(skies)) {
  test(`the ${name} card shows the logo and title, and is light enough to send`, async () => {
    const file = test.info().outputPath('card.png')
    await drawCard({ title: 'A title to look for', meta: 'Someone' }, file, at)

    const { width, height } = await sharp(file).metadata()
    expect([width, height]).toEqual([1200, 630])
    // Chat apps leave out pictures that are too heavy.
    expect(statSync(file).size).toBeLessThan(300_000)

    const logo = { left: 72, top: 56, width: 142, height: 90 }
    const title = { left: 72, top: 420, width: 720, height: 90 }
    expect(await brightShare(file, logo)).toBeGreaterThan(0.02)
    expect(await brightShare(file, title)).toBeGreaterThan(0.05)
  })
}

// The name is letters with a pen line around them. Without the line it looks thin.
test('the logo is as heavy on cards and in tabs as on the page', () => {
  const weights = [
    'src/components/widgets/LogoButton.astro',
    'src/assets/logo.svg',
    'public/favicon.svg',
    'public/favicon-light.svg',
    'public/favicon-dark.svg',
  ].map(
    (file) => /stroke-width="([\d.]+)"/.exec(readFileSync(file, 'utf8'))?.[1]
  )
  expect(weights).toEqual(weights.map(() => '5'))
})

test('sentences and small print show in grey under the title', async () => {
  const intro = test.info().outputPath('intro.png')
  const meta = test.info().outputPath('meta.png')
  const lines = ['The first sentence is here.', 'The second is under it.']
  await drawCard({ title: 'Someone', intro: lines }, intro, skies.sunset)
  await drawCard({ title: 'A & B', meta: 'Me · 2026' }, meta, skies.sunset)

  const first = { left: 72, top: 465, width: 400, height: 45 }
  const second = { ...first, top: 521 }
  const print = { left: 72, top: 535, width: 130, height: 32 }
  expect(await brightShare(intro, first, 130)).toBeGreaterThan(0.05)
  expect(await brightShare(intro, second, 130)).toBeGreaterThan(0.05)
  expect(await brightShare(meta, print, 130)).toBeGreaterThan(0.05)
})

test('the sky is red in the west at sunset, and blue all over at night', async () => {
  const west = { left: 950, top: 0, width: 250, height: 120 }
  const sunset = test.info().outputPath('sunset.png')
  const night = test.info().outputPath('night.png')
  await drawCard({ title: 'Dusk' }, sunset, skies.sunset)
  await drawCard({ title: 'Dark' }, night, skies.night)

  const evening = await colorOf(sunset, west)
  expect(evening.red).toBeGreaterThan(evening.blue * 1.5)
  const dark = await colorOf(night, west)
  expect(dark.blue).toBeGreaterThan(dark.red * 1.5)
})
