import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import type { Page } from '@playwright/test'

// The rules in DESIGN.md. If one of these fails on purpose, change both.

const PAGES = [
  '/',
  '/blog/',
  '/thoughts/',
  '/uses/',
  '/now/',
  '/colophon/',
  '/404.html',
  '/blog/2025/homelab-printer/',
  '/blog/2024/cs50/',
  '/thoughts/simple-code/',
]
/** In pixels; the "Text" table in DESIGN.md says what each is for. */
const TEXT_SIZES = [12, 14, 15, 16, 16.8, 18, 19.2, 20.2, 22.4, 25.6, 36]

// Only the built site answers, so results don't depend on the weather.
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => {
    const url = route.request().url()
    return url.startsWith(`${baseURL}/`) && !url.startsWith(`${baseURL}/api/`)
      ? route.continue()
      : route.abort()
  })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
})

/** The sky's color just now, as browsers report it. */
const getAccent = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('i')
    probe.style.color = 'var(--accent)'
    document.body.append(probe)
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  })

for (const path of PAGES)
  test(`text on ${path} keeps to the sizes and headings of the site`, async ({
    page,
  }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      const odd = await page.evaluate((sizes) => {
        const found: string[] = []
        const texts = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT
        )
        while (texts.nextNode()) {
          const text = texts.currentNode.textContent!.trim()
          const el = texts.currentNode.parentElement!
          if (!text || !el.checkVisibility()) continue
          if (el.closest('.sr-only, .expressive-code, .giscus')) continue
          const { fontSize, textTransform } = getComputedStyle(el)
          const size = Math.round(parseFloat(fontSize) * 10) / 10
          if (!sizes.includes(size)) found.push(`${size}px: ${text}`)
          if (textTransform === 'uppercase' && !el.closest('.group-label'))
            found.push(`capitals without .group-label: ${text}`)
        }
        return found
      }, TEXT_SIZES)
      expect(odd).toEqual([])
    }
  })

test('small headings and post titles look the same on every page', async ({
  page,
}) => {
  const looks = { '.group-label': new Set(), '.post-link-title': new Set() }
  for (const path of PAGES) {
    await page.goto(path)
    const accent = await getAccent(page)
    for (const [selector, seen] of Object.entries(looks)) {
      const styles = await page.locator(selector).evaluateAll((els, accent) => {
        return els.map((el) => {
          const { color, fontFamily, fontWeight } = getComputedStyle(el)
          return [
            // The sky may move on between two pages.
            color === accent ? 'accent' : color,
            fontFamily.split(',')[0],
            fontWeight,
          ].join(' ')
        })
      }, accent)
      for (const style of styles) seen.add(style)
    }
  }
  expect([...looks['.group-label']]).toEqual(['accent "DM Mono" 400'])
  expect([...looks['.post-link-title']]).toEqual([
    'rgb(255, 255, 255) Inter 400',
  ])
})

test('icons beside text wear the color of the sky', async ({ page }) => {
  for (const [path, icons] of [
    ['/', '.readout-icon'],
    ['/now/', ".pill [class*='i-ph-']"],
    ['/uses/', '.uses-icon'],
    ['/colophon/', '.uses-icon'],
  ] as const) {
    await page.goto(path)
    // They fade to it when the sky arrives.
    await expect
      .poll(async () => {
        const accent = await getAccent(page)
        const colors = await page
          .locator(icons)
          .evaluateAll((els) => els.map((el) => getComputedStyle(el).color))
        return colors.length > 0 && colors.every((color) => color === accent)
      }, `${icons} on ${path}`)
      .toBe(true)
  }
})

test('every page has the sky over a near-black or white page', async ({
  page,
}) => {
  for (const [colorScheme, background] of [
    ['dark', 'rgb(5, 5, 5)'],
    ['light', 'rgb(255, 255, 255)'],
  ] as const) {
    await page.emulateMedia({ colorScheme })
    for (const path of PAGES) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveCSS(
        'background-color',
        background
      )
      await expect(page.locator('home-sky[data-ready]')).toBeVisible()
      await expect(page.locator(`.sky-${colorScheme}`)).toHaveCSS(
        'opacity',
        '1'
      )
    }
  }
})

/** How much brighter than the bare page a spot is, on average: 0 to 250. */
async function readLight(page: Page) {
  const { data, info } = await sharp(await page.screenshot({ fullPage: true }))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const lightAt = (left: number, top: number, size = 24) => {
    let sum = 0
    for (let y = top; y < top + size; y++)
      for (let x = left; x < left + size; x++)
        for (let channel = 0; channel < 3; channel++)
          sum += data[(y * info.width + x) * 3 + channel]!
    return sum / (size * size * 3) - 5
  }
  return { data, lightAt, width: info.width, height: info.height }
}

// All four: each has colors of its own, which can go wrong on their own.
for (const [name, time, sunny] of [
  ['sunrise', '2026-01-10T06:55:00+05:30', 'left'],
  ['noon', '2026-01-10T12:30:00+05:30', null],
  ['sunset', '2026-01-10T18:15:00+05:30', 'right'],
  ['night', '2026-01-10T22:30:00+05:30', null],
] as const)
  test(`at ${name} the sky's light runs down the margins and gives out`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(time))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/now/')
    const spill = page.locator('.sky-spill')
    await expect(page.locator('.sky-dark')).toHaveCSS('opacity', '1')
    // It scrolls with the page, and is not stuck to the screen.
    await expect(spill).toHaveCSS('position', 'absolute')
    // Leave only the light: stars, fonts and widgets arrive when they like.
    await page.addStyleTag({
      content: `body > :not(home-sky, .sky-spill), home-sky canvas {
        visibility: hidden !important;
      }`,
    })

    const lit = await readLight(page)
    const edges = { left: 0, right: lit.width - 24 }
    const left = lit.lightAt(edges.left, 700)
    const right = lit.lightAt(edges.right, 700)
    expect(Math.max(left, right)).toBeGreaterThan(1)
    if (sunny === 'left') expect(left).toBeGreaterThan(right + 1)
    if (sunny === 'right') expect(right).toBeGreaterThan(left + 1)
    // Dimmer all the way down on both sides, but for the grain, then nothing.
    for (const left of Object.values(edges)) {
      for (let top = 100; top < lit.height - 124; top += 100)
        expect(lit.lightAt(left, top + 100)).toBeLessThan(
          lit.lightAt(left, top) + 0.5
        )
      expect(lit.lightAt(left, lit.height - 100)).toBe(0)
    }

    // It leaves the page behind the text alone and darkens nothing. Judged without
    // the sky in front, whose fades browsers round differently from one picture of
    // the same page to the next: by one level, as much as the mistake looked for.
    const text = (await page.locator('main .prose').first().boundingBox())!
    await page.addStyleTag({ content: 'home-sky { visibility: hidden }' })
    const alone = await readLight(page)
    await spill.evaluate((el) => (el.style.display = 'none'))
    const bare = await readLight(page)
    expect(bare.height).toBe(alone.height)
    let changedBehindText = 0
    let darkened = 0
    alone.data.forEach((value, i) => {
      const change = value - bare.data[i]!
      if (!change) return
      if (change < 0) darkened++
      const x = Math.floor(i / 3) % lit.width
      if (x >= text.x && x < text.x + text.width) changedBehindText++
    })
    expect({ changedBehindText, darkened }).toEqual({
      changedBehindText: 0,
      darkened: 0,
    })
  })

test('the margins are only lit in the dark, and only where they are wide', async ({
  page,
}) => {
  const spill = page.locator('.sky-spill')
  await page.setViewportSize({ width: 1120, height: 900 })
  await page.goto('/')
  await expect(spill).toBeVisible()
  await page.setViewportSize({ width: 1119, height: 900 })
  await expect(spill).toBeHidden()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(spill).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await expect(spill).toBeHidden()
})

for (const width of [390, 1280])
  test(`Uses keeps its boxes, equally tall in a row, at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/uses/')
    const boxes = await page.locator('.uses-card').evaluateAll((els) =>
      els.map((el) => {
        const { top, height } = el.getBoundingClientRect()
        const { borderTopWidth, borderLeftWidth } = getComputedStyle(el)
        return {
          top: Math.round(top),
          height: Math.round(height),
          framed: borderTopWidth === '1px' && borderLeftWidth === '1px',
        }
      })
    )
    expect(boxes.length).toBeGreaterThan(20)
    expect(boxes.every((box) => box.framed)).toBe(true)
    for (const row of Map.groupBy(boxes, (box) => box.top).values())
      expect(new Set(row.map((box) => box.height)).size).toBe(1)
  })

for (const [width, columns] of [
  [320, 1],
  [1280, 2],
] as const)
  test(`the facts on Now share one box at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/now/')
    const parts = await page.locator('.pill-group > .pill').evaluateAll((els) =>
      els.map((el) => {
        const { left, right } = el.getBoundingClientRect()
        const ends = [...el.children].map(
          (child) => child.getBoundingClientRect().right
        )
        return { left: Math.round(left), fits: Math.max(...ends) <= right }
      })
    )
    expect(parts).toHaveLength(4)
    expect(new Set(parts.map((part) => part.left)).size).toBe(columns)
    expect(parts.every((part) => part.fits)).toBe(true)
  })

test('the menu turns the color of the sky when pointed at', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/blog/')
  const accent = await getAccent(page)
  for (const item of [
    'a[href="/uses/"]',
    'a[title*="GitHub"]',
    '#theme-switch',
  ]) {
    const link = page.locator(`.main-nav ${item}`).first()
    await expect(link).not.toHaveCSS('color', accent)
    await link.hover()
    await expect(link).toHaveCSS('color', accent)
    await expect(link).toHaveCSS('opacity', '1')
  }
})

test('the links that close the homepage are quiet until pointed at', async ({
  page,
}) => {
  await page.goto('/')
  const accent = await getAccent(page)
  const links = page.locator('.footer-inner .home-links a')
  await expect(links).toHaveCount(4)
  for (const link of await links.all()) {
    await expect(link).toHaveCSS('border-bottom-width', '0px')
    await expect(link).not.toHaveCSS('color', accent)
    await link.hover()
    await expect(link).toHaveCSS('color', accent)
  }
})

test('the heart beats and light runs through the commit, unless motion is unwanted', async ({
  page,
}) => {
  await page.goto('/')
  const hash = page.locator('.commit-hash')
  const isBeating = () =>
    page
      .locator('.heart-icon')
      .evaluate((el) => el.getAnimations()[0]?.playState === 'running')
  const getShine = () =>
    hash.evaluate((el) => {
      const [animation] = el.getAnimations()
      const { backgroundClip } = getComputedStyle(el)
      return [animation?.playState, backgroundClip]
    })
  await expect(hash).toHaveText(/^[0-9a-f]{7,}$/)
  const accent = await getAccent(page)
  await expect(hash).toHaveCSS('color', accent)
  expect(await getShine()).toEqual([undefined, 'border-box'])
  expect(await isBeating()).toBe(false)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await getShine()).toEqual(['running', 'text'])
  expect(await isBeating()).toBe(true)

  await hash.hover()
  await expect(hash).toHaveCSS('color', 'rgb(255, 255, 255)')
})
