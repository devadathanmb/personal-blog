import { expect, test } from '@playwright/test'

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
    'rgb(255, 255, 255) Inter 600',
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
