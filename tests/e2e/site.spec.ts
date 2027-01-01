import { expect, test } from '@playwright/test'
import sharp from 'sharp'

// Only the built site answers. The preview server would pass /api on to a local
// Worker, so results would depend on whether one is running.
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => {
    const url = route.request().url()
    return url.startsWith(`${baseURL}/`) && !url.startsWith(`${baseURL}/api/`)
      ? route.continue()
      : route.abort()
  })
})

test('mobile list fits and navigation state matches visibility', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/blog/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toHaveCSS('opacity', '1')
  const rows = page.locator('.list-item-meta')
  await expect(rows.first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(
    await rows.evaluateAll((items) =>
      items.every((item) => item.scrollWidth <= item.clientWidth)
    )
  ).toBe(true)
  const menu = page.getByRole('button', { name: 'Navigation', exact: true })
  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#nav-panel')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#nav-panel')).toBeHidden()
  await menu.click()
  await page.locator('#backdrop').click({ position: { x: 2, y: 2 } })
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#to-top-button')).toBeHidden()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('#tag-open-button')).toBeHidden()
})

test('times in posts stay text', async ({ page }) => {
  await page.goto('/blog/2024/fyle-offsite/')
  await expect(page.locator('article')).toContainText('at 12:45 PM')
})

test('floating buttons keep out of the way and give focus back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/blog/2025/homelab-printer/')
  const floating = page.getByRole('button', { name: 'Open contents' })
  await expect(floating).toBeHidden()
  const scrollTo = (top: number) =>
    page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), top)
  await scrollTo(1500)
  // Two scrolls in one frame would count as a single scroll down.
  await expect(page.locator('html')).toHaveAttribute('data-reading')
  await expect(floating).toBeHidden()
  await scrollTo(1400)
  await floating.click()
  await expect(page.locator('#toc-panel')).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.locator('#toc-panel')).toBeHidden()
  await expect(floating).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(1400)
})

for (const { panel, opener, path, outside } of [
  { panel: '#nav-panel', opener: 'Navigation', path: '/blog/', outside: 2 },
  { panel: '#tag-panel', opener: 'Filter by tag', path: '/blog/', outside: 2 },
  {
    panel: '#toc-panel',
    opener: /contents/i,
    path: '/blog/2025/homelab-printer/',
    outside: 2,
  },
  { panel: '#search-panel', opener: 'Search', path: '/blog/', outside: 840 },
]) {
  test(`${panel} opens again after a tap outside closes it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    const button = page.getByRole('button', { name: opener }).first()
    const sheet = page.locator(panel)
    // Let each slide finish: closing one that had was what used to break.
    const settle = () =>
      sheet.evaluate((el) =>
        Promise.all(el.getAnimations().map((slide) => slide.finished))
      )
    for (let round = 0; round < 3; round++) {
      await button.click()
      await settle()
      await expect(sheet).toBeInViewport({ ratio: 0.9 })
      await page.mouse.click(2, outside)
      await expect(sheet).toBeHidden()
      await expect(page.locator('#backdrop')).toBeHidden()
    }
    // Opened again while still sliding away.
    await button.click()
    await settle()
    await page.evaluate(() => {
      document.getElementById('backdrop')?.click()
    })
    await button.evaluate((el: HTMLElement) => el.click())
    await settle()
    await page.waitForTimeout(500)
    await expect(sheet).toBeInViewport({ ratio: 0.9 })
    await expect(page.locator('#backdrop')).toBeVisible()
  })
}

test('search uses the production index and keeps links named', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('a[aria-label="Open in new tab"]')).toHaveCount(0)
  await page.locator('#search-switch').click()
  const indexRequest = page.waitForRequest('**/pagefind/pagefind.js')
  const delayed = Promise.withResolvers<void>()
  await page.route('**/pagefind/pagefind.js', async (route) => {
    await delayed.promise
    await route.continue()
  })
  await page.locator('#search-input').fill('unfinished query')
  await indexRequest
  await page.locator('#search-input').fill('linux')
  delayed.resolve()
  const result = page.locator('#search-content a').first()
  await expect(result).toHaveAttribute('href', /autologin-in-linux/)
  await result.click()
  await expect(page.locator('mark.pagefind-highlight').first()).toBeVisible()
  await page.goto('/blog/2025/homelab-printer/')
  await expect(
    page.getByRole('link', { name: 'Raspberry Pi', exact: true }).first()
  ).toBeVisible()
})

test('a late track response cannot replace the track after navigating back', async ({
  page,
}) => {
  const responseBody = (title: string) => ({
    payload: {
      listens: [
        { track_metadata: { track_name: title, artist_name: 'Artist' } },
      ],
    },
  })
  const firstRequest = page.waitForRequest('**/playing-now')
  let delayed = true
  const gate = Promise.withResolvers<void>()
  await page.route('**/playing-now', async (route) => {
    if (delayed) {
      delayed = false
      await gate.promise
      await route.fulfill({ json: responseBody('Old track') })
    } else {
      await route.fulfill({ json: responseBody('New track '.repeat(10)) })
    }
  })
  await page.goto('/now/', { waitUntil: 'domcontentloaded' })
  await firstRequest
  await page.locator('nav a[href="/blog/"]').first().click()
  await expect(page).toHaveURL(/\/blog\/$/)
  await page.goBack()
  const track = page.locator('#np-track')
  await expect(track).toContainText('New track')
  const received = page.waitForResponse('**/playing-now')
  gate.resolve()
  await (await received).finished()
  await expect(track).toHaveText('New track '.repeat(10))
})

test('offline weather and a long playing track respect reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            {
              track_metadata: {
                track_name: 'A long playing track '.repeat(8),
                artist_name: 'Artist',
              },
            },
          ],
        },
      },
    })
  )
  await page.goto('/now/')
  await expect(page.locator('music-icon')).toHaveAttribute('data-playing', '')
  await expect(page.locator('.lw-weather')).toHaveCount(0)
  await expect(page.locator('music-icon .record')).toHaveCSS(
    'animation-name',
    'none'
  )
  // It can't glide past, so it is there in full.
  const title = page.locator('#np-track')
  await expect(title).toHaveCSS('white-space', 'normal')
  expect(
    await title.evaluate((el) => el.getAnimations({ subtree: true }).length)
  ).toBe(0)
})

for (const [name, origin_url, href] of [
  [
    'the video it was played from, without the playlist',
    'https://music.youtube.com/watch?v=abc123&list=RDmix',
    'https://music.youtube.com/watch?v=abc123',
  ],
  [
    'a search when it came from somewhere private',
    'http://jellyfin.local/song/1',
    'https://music.youtube.com/search?q=Song+%26+Dance+Artist',
  ],
  [
    'a search when the source is unknown',
    undefined,
    'https://music.youtube.com/search?q=Song+%26+Dance+Artist',
  ],
] as const) {
  test(`the song links to ${name}`, async ({ page }) => {
    await page.route('https://api.listenbrainz.org/**', (route) =>
      route.fulfill({
        json: {
          payload: {
            listens: [
              {
                track_metadata: {
                  track_name: 'Song & Dance',
                  artist_name: 'Artist',
                  additional_info: { origin_url },
                },
              },
            ],
          },
        },
      })
    )
    await page.goto('/')
    await expect(
      page.getByRole('link', { name: 'Song & Dance' })
    ).toHaveAttribute('href', href)
    await page.goto('/now/')
    await expect(page.locator('#np-track')).toHaveAttribute('href', href)
  })
}

test('the watching pill loads after coming back mid-request', async ({
  page,
}) => {
  const gate = Promise.withResolvers<void>()
  let requests = 0
  await page.route('**/api/watching', async (route) => {
    const title = `Film ${++requests}`
    if (requests === 1) await gate.promise
    await route.fulfill({
      json: {
        latest: { title, subtitle: 'Movie', watchedAt: 1_700_000_000 },
        current: null,
      },
    })
  })
  const firstRequest = page.waitForRequest('**/api/watching')
  await page.goto('/now/', { waitUntil: 'domcontentloaded' })
  await firstRequest
  await page.locator('nav a[href="/blog/"]').first().click()
  await expect(page).toHaveURL(/\/blog\/$/)
  await page.goBack()
  const title = page.locator('#simkl-title')
  await expect(title).toHaveText('Film 2')
  const received = page.waitForResponse('**/api/watching')
  gate.resolve()
  await (await received).finished()
  await expect(title).toHaveText('Film 2')
})

for (const [path, music] of [
  ['/', "[data-part='music']"],
  ['/now/', '.now-playing-widget'],
] as const)
  test(`notes rise on ${path} only while a song is playing`, async ({
    page,
  }) => {
    let playing = true
    await page.clock.install()
    await page.route('https://api.listenbrainz.org/**', (route) => {
      const isPlayingNow = route.request().url().endsWith('/playing-now')
      const track = {
        listened_at: 1,
        track_metadata: { track_name: 'Song', artist_name: 'Artist' },
      }
      return route.fulfill({
        json: { payload: { listens: isPlayingNow && !playing ? [] : [track] } },
      })
    })
    await page.goto(path)
    const widget = page.locator(music)
    const icon = widget.locator('music-icon')
    const notes = icon.locator('.stream > span')
    await expect(widget).toContainText('Now playing')
    await expect(icon).toHaveAttribute('data-playing', '')
    await page.clock.runFor(3000)
    await expect(notes.first()).toBeAttached()

    // They stop at once for anyone who asks for less motion.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(notes).toHaveCount(0)
    await page.clock.runFor(3000)
    await expect(notes).toHaveCount(0)

    playing = false
    await page.clock.runFor(60_000)
    await expect(widget).toContainText('ago')
    await expect(icon).not.toHaveAttribute('data-playing')
  })

test('a long playing title reveals its end once and rests at the start', async ({
  page,
}) => {
  await page.clock.install()
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            {
              track_metadata: {
                track_name: 'A long playing track '.repeat(5),
                artist_name: 'Artist',
              },
            },
          ],
        },
      },
    })
  )
  await page.goto('/now/')
  await page.clock.runFor(1000)
  const title = page.locator('#np-track')
  await expect(title).toHaveText('A long playing track '.repeat(5))
  const positions = await title.evaluate((link) => {
    const label = link.querySelector('span')!
    const motion = label.getAnimations()[0]!
    const endTime = Number(motion.effect!.getComputedTiming().endTime)
    const bounds = link.getBoundingClientRect()
    const at = (time: number) => {
      motion.currentTime = time
      return label.getBoundingClientRect()
    }
    motion.pause()
    const start = at(2900).left - bounds.left
    const end = at(endTime - 2000).right - bounds.right
    motion.finish()
    return {
      start,
      end,
      rest: label.getBoundingClientRect().left - bounds.left,
    }
  })
  for (const offset of Object.values(positions))
    expect(Math.abs(offset)).toBeLessThan(1)

  const refresh = page.waitForResponse('**/playing-now')
  await page.clock.runFor(30_000)
  await (await refresh).finished()
  await page.clock.runFor(1000)
  expect(
    await title.evaluate((el) => el.getAnimations({ subtree: true }).length)
  ).toBe(0)
})

test('a long recently played title stays still, and is there in full', async ({
  page,
}) => {
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: route.request().url().endsWith('/playing-now')
            ? []
            : [
                {
                  listened_at: 1,
                  track_metadata: {
                    track_name: 'Old song '.repeat(10),
                    artist_name: 'Artist',
                  },
                },
              ],
        },
      },
    })
  )
  await page.goto('/now/')
  const title = page.locator('#np-track')
  await expect(title).toHaveText('Old song '.repeat(10))
  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
  expect(
    await title.evaluate((el) => el.getAnimations({ subtree: true }).length)
  ).toBe(0)
})

test('a song title that grows after it was measured starts to scroll', async ({
  page,
}) => {
  await page.clock.install()
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            {
              track_metadata: {
                track_name: 'A short title',
                // Keeps the pill at its full width throughout.
                artist_name: 'A long artist name '.repeat(8),
              },
            },
          ],
        },
      },
    })
  )
  await page.goto('/now/')
  await page.clock.runFor(1000)
  const artist = page.locator('#np-artist')
  await expect(artist).toContainText('A long artist name')
  expect(await artist.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
  await expect(page.getByText('Now playing')).toBeInViewport()
  const animations = () =>
    page.locator('#np-track span').evaluate((el) => el.getAnimations().length)
  expect(await animations()).toBe(0)
  // As when a wider font arrives late.
  await page.addStyleTag({ content: '#np-track { letter-spacing: 1em }' })
  const refresh = page.waitForResponse('**/playing-now')
  await page.clock.runFor(30_000)
  await (await refresh).finished()
  await page.clock.runFor(1000)
  await expect.poll(animations).toBe(1)
})

test('only a theme picked with the button is remembered', async ({ page }) => {
  const html = page.locator('html')
  const stored = () => page.evaluate(() => localStorage.getItem('theme'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/blog/')
  await expect(html).not.toHaveClass(/dark/)
  expect(await stored()).toBeNull()

  // Changed while the site was closed.
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(html).toHaveClass(/dark/)

  await page.getByRole('switch', { name: 'Dark mode' }).click()
  await expect(html).not.toHaveClass(/dark/)
  expect(await stored()).toBe('light')
  await page.reload()
  await expect(html).not.toHaveClass(/dark/)
  await page.locator('nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/\/now\/$/)
  await expect(html).not.toHaveClass(/dark/)
})

test('a picked theme outlives navigation when storage is full', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'dark')
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage is full', 'QuotaExceededError')
    }
  })
  await page.goto('/blog/')
  const html = page.locator('html')
  await expect(html).toHaveClass(/dark/)
  await page.getByRole('switch', { name: 'Dark mode' }).click()
  await expect(html).not.toHaveClass(/dark/)
  await page.locator('nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/\/now\/$/)
  await expect(page.locator('.now-playing-widget')).toBeVisible()
  await expect(html).not.toHaveClass(/dark/)
})

test('everything works with site data blocked', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage'])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException('Access is denied', 'SecurityError')
        },
      })
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const html = page.locator('html')
  await expect(html).toHaveClass(/dark/)
  await page.getByRole('switch', { name: 'Dark mode' }).click()
  await expect(html).not.toHaveClass(/dark/)
  await page.locator('nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/\/now\/$/)
  await expect(page.locator('.now-playing-widget')).toBeVisible()
  await expect(html).not.toHaveClass(/dark/)
  await page.goto('/')
  // The sun still answers to being dragged.
  await page.locator('day-arc input').fill('720')
  await expect(page.locator('day-arc [data-part="time"]')).toHaveText(
    '12:00 pm'
  )
  await page.goto('/blog/')
  await page.locator('#search-switch').click()
  await page.locator('#search-input').fill('linux')
  await expect(page.locator('#search-content a').first()).toBeVisible()
  expect(errors).toEqual([])
})

for (const width of [320, 390, 768])
  test(`the footer is centred and clear of the button at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await page.evaluate(async () => {
      await document.fonts.ready
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: 'instant',
      })
    })
    const button = page.locator('#to-top-button')
    await expect(button).toBeVisible()
    const corner = (await button.boundingBox())!
    const lines = new Map<number, { left: number; right: number }>()
    // All at once, as the page above can still change height and move them.
    const parts = await page
      .locator('.footer-copyright, .footer-built, .footer-commit')
      .evaluateAll((els) =>
        els.map((el) => {
          // The words themselves: a box can be wider than what it holds.
          const boxes = [...el.childNodes]
            .filter(
              (node) =>
                node.textContent!.trim() ||
                (node instanceof Element && node.clientWidth)
            )
            .filter(
              (node) =>
                !(node instanceof Element) ||
                getComputedStyle(node).position !== 'absolute'
            )
            .map((node) => {
              const range = document.createRange()
              range.selectNode(node)
              return range.getBoundingClientRect()
            })
          const { top, bottom } = el.getBoundingClientRect()
          return {
            left: Math.min(...boxes.map((box) => box.left)),
            right: Math.max(...boxes.map((box) => box.right)),
            middle: Math.round((top + bottom) / 2),
          }
        })
      )
    expect(parts).toHaveLength(3)
    for (const { left, right, middle } of parts) {
      expect(right).toBeLessThan(corner.x)
      const line = lines.get(middle)
      lines.set(middle, {
        left: Math.min(left, line?.left ?? left),
        right: Math.max(right, line?.right ?? right),
      })
    }
    for (const { left, right } of lines.values())
      expect(Math.abs((left + right) / 2 - width / 2)).toBeLessThan(6)
  })

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`drizzle shows under a sky reported clear (motion: ${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion })
    await page.setViewportSize({ width: 412, height: 800 })
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({
        json: {
          current: {
            temperature_2m: 31,
            weather_code: 51,
            is_day: 1,
            cloud_cover: 0,
          },
        },
      })
    )
    await page.goto('/')
    // The hours it arrives through are dry: nobody knows their weather.
    await expect(page.locator('day-arc [data-part="weather"]')).toContainText(
      '31°',
      { timeout: 10_000 }
    )
    const rain = page.locator('.sky-rain')
    await expect(page.locator('.sky-clouds')).toBeVisible()
    await expect(rain).toBeVisible()
    /** Share of the canvas with some rain on it, in percent. */
    const wet = () =>
      rain.evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height)
        let drawn = 0
        for (let i = 3; i < data.length; i += 4) if (data[i]) drawn++
        return (drawn / (data.length / 4)) * 100
      })
    await expect.poll(wet).toBeGreaterThan(0.4)

    // A phone's address bar sliding away must not scatter the drops afresh.
    const resets = await rain.evaluate(async (canvas) => {
      let count = 0
      const watcher = new MutationObserver((changes) => {
        count += changes.length
      })
      watcher.observe(canvas, { attributeFilter: ['width'] })
      window.dispatchEvent(new Event('resize'))
      await new Promise(requestAnimationFrame)
      watcher.disconnect()
      return count
    })
    expect(resets).toBe(0)

    // Nobody knows the weather at the hour the sun is dragged to.
    const sun = page.locator('day-arc input')
    await sun.evaluate((input: HTMLInputElement) => {
      input.value = '720'
      input.dispatchEvent(new Event('input'))
    })
    await expect(rain).toBeHidden()
    await sun.dispatchEvent('change')
    await expect(rain).toBeVisible()

    // The same rain falls on the next page.
    await page.getByRole('button', { name: 'Navigation', exact: true }).click()
    await page.locator('#nav-panel a[href="/now/"]').click()
    await expect(page).toHaveURL(/\/now\/$/)
    await expect.poll(wet).toBeGreaterThan(0.4)
  })

test('rain stops moving as soon as reduced motion is turned on', async ({
  page,
}) => {
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: {
          temperature_2m: 24,
          weather_code: 63,
          is_day: 1,
          cloud_cover: 90,
        },
      },
    })
  )
  await page.goto('/blog/')
  const rain = page.locator('.sky-rain')
  await expect(rain).toBeVisible()
  /** Whether the drops are somewhere else a few frames later. */
  const moves = () =>
    rain.evaluate(async (canvas: HTMLCanvasElement) => {
      const before = canvas.toDataURL()
      await new Promise((resolve) => setTimeout(resolve, 200))
      return canvas.toDataURL() !== before
    })
  await expect.poll(moves).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(moves).toBe(false)
  await expect(rain).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(moves).toBe(true)
})

test('a sun or moon leads the reading line across the top of a post', async ({
  page,
}) => {
  await page.goto('/blog/2025/homelab-printer/')
  const sun = page.locator('#reading-progress .sun')
  await expect(sun).toHaveCSS('opacity', '0')
  /** How far the line has come, in tenths, and whether the sun is at its tip.
      Measured together, as the next scroll moves both. */
  const measure = () =>
    page.locator('#reading-progress').evaluate((reading) => {
      const line = reading.querySelector('.line')!.getBoundingClientRect()
      const sun = reading.querySelector('.sun')!.getBoundingClientRect()
      const gap = Math.abs((sun.left + sun.right) / 2 - line.right)
      return {
        tenths: Math.round((line.width / reading.clientWidth) * 10),
        atTip: gap < 6,
      }
    })
  for (const tenths of [3, 10]) {
    await page.evaluate((tenths) => {
      const { scrollHeight, clientHeight } = document.documentElement
      window.scrollTo({
        top: ((scrollHeight - clientHeight) * tenths) / 10,
        behavior: 'instant',
      })
    }, tenths)
    await expect.poll(measure).toEqual({ tenths, atTip: true })
    await expect(sun).toHaveCSS('opacity', '1')
  }
  // It never leaves the screen, not even at the end.
  await expect(sun).toBeInViewport({ ratio: 1 })

  const lookAt = (time: string) =>
    page.evaluate((time) => {
      document.dispatchEvent(
        new CustomEvent('sky:scrub', { detail: new Date(time) })
      )
    }, time)
  await lookAt('2026-01-10T12:30:00+05:30')
  await expect(page.locator('html')).not.toHaveAttribute('data-night')
  const day = await sun.evaluate((el) => getComputedStyle(el).backgroundColor)
  await lookAt('2026-01-10T22:30:00+05:30')
  await expect(page.locator('html')).toHaveAttribute('data-night')
  await expect(sun).not.toHaveCSS('background-color', day)
})

test('clouds travel with the hours while the sun is dragged, and come back', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-01-10T11:00:00+05:30') })
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: {
          temperature_2m: 27,
          weather_code: 2,
          is_day: 1,
          cloud_cover: 35,
        },
      },
    })
  )
  await page.goto('/blog/')
  const sky = page.locator('home-sky')
  const clouds = page.locator('.sky-clouds')
  await expect(clouds).toBeVisible()
  await page.clock.runFor(5000)
  /** How much cloud there is in each column, near the top. */
  const look = () =>
    clouds.evaluate((canvas: HTMLCanvasElement) => {
      const { data, width } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, 120)
      const columns = new Array<number>(width).fill(0)
      for (let i = 3; i < data.length; i += 4)
        columns[((i - 3) / 4) % width]! += data[i]!
      return columns
    })
  /** How far to the right the clouds in one look are in the next, in pixels: where
      their shapes agree best, however thick they are by then. */
  const travel = (before: number[], after: number[]) => {
    const agreement = (shift: number) => {
      const from = before.slice(Math.max(0, -shift), before.length - shift)
      const to = after.slice(Math.max(0, shift))
      const count = Math.min(from.length, to.length)
      const mean = (values: number[]) =>
        values.slice(0, count).reduce((a, b) => a + b, 0) / count
      const [fromMean, toMean] = [mean(from), mean(to)]
      let [both, one, other] = [0, 0, 0]
      for (let i = 0; i < count; i++) {
        const a = from[i]! - fromMean
        const b = to[i]! - toMean
        both += a * b
        one += a * a
        other += b * b
      }
      return both / Math.sqrt(one * other)
    }
    const shifts = Array.from({ length: 401 }, (_, i) => i - 200)
    return shifts.reduce((a, b) => (agreement(b) > agreement(a) ? b : a))
  }
  const scrub = (time: string | null) =>
    page.evaluate((time) => {
      const detail = time && new Date(time)
      document.dispatchEvent(new CustomEvent('sky:scrub', { detail }))
    }, time)

  const before = await look()
  await scrub('2026-01-10T12:00:00+05:30')
  await page.clock.runFor(2000)
  // Some ten pixels of this is the two seconds that went by.
  expect(travel(before, await look())).toBeGreaterThan(80)
  await expect(sky).toHaveAttribute('data-scrubbing')

  await scrub(null)
  await page.clock.runFor(2000)
  await expect(sky).not.toHaveAttribute('data-scrubbing')
  expect(Math.abs(travel(before, await look()))).toBeLessThan(40)
})

test('stars twinkle at night, and hold still with reduced motion', async ({
  page,
}) => {
  await page.goto('/blog/')
  const stars = page.locator('.sky-stars')
  const lookAt = (time: string) =>
    page.evaluate((time) => {
      document.dispatchEvent(
        new CustomEvent('sky:scrub', { detail: new Date(time) })
      )
    }, time)
  await lookAt('2026-01-10T12:30:00+05:30')
  await expect(stars).toBeHidden()
  await lookAt('2026-01-10T22:30:00+05:30')
  await expect(stars).toBeVisible()
  /** Whether any star looks different a few frames later. */
  const twinkle = () =>
    stars.evaluate(async (canvas: HTMLCanvasElement) => {
      const before = canvas.toDataURL()
      await new Promise((resolve) => setTimeout(resolve, 200))
      return canvas.toDataURL() !== before
    })
  await expect.poll(twinkle).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(twinkle).toBe(false)
  await expect(stars).toBeVisible()
})

test('the stars get sharper when a visitor zooms in with two fingers', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-01-10T22:30:00+05:30'))
  await page.goto('/blog/')
  const stars = page.locator('.sky-stars')
  await expect(stars).toBeVisible()
  /** Pixels drawn for each one of the page. */
  const sharpness = () =>
    stars.evaluate((canvas: HTMLCanvasElement) =>
      Math.round((canvas.width / canvas.clientWidth) * 10)
    )
  await expect.poll(sharpness).toBe(10)
  const session = await page.context().newCDPSession(page)
  const pinch = (scaleFactor: number) =>
    session.send('Input.synthesizePinchGesture', {
      x: 300,
      y: 100,
      scaleFactor,
    })
  await pinch(2)
  await expect.poll(sharpness).toBe(20)
  await pinch(0.5)
  await expect.poll(sharpness).toBe(10)
})

test('the sky over the homepage arrives from the last sunset, once a visit', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-01-10T22:30:00+05:30'))
  const sky = page.locator('home-sky')
  const time = page.locator('day-arc [data-part="time"]')
  const root = page.locator('html')
  await page.goto('/')
  await expect(sky).toHaveAttribute('data-scrubbing')
  // Before sunset, then after.
  await expect(root).not.toHaveAttribute('data-night')
  await expect(time).toHaveText(/^(5|6):/)
  await expect(root).toHaveAttribute('data-night')
  await expect(time).toHaveText('10:30 pm', { timeout: 10_000 })
  await expect(sky).not.toHaveAttribute('data-scrubbing')

  await page.locator('.main-nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/now/)
  await page.goBack()
  await expect(time).toHaveText('10:30 pm')
  await expect(sky).not.toHaveAttribute('data-scrubbing')
})

test('the sky is back to now for whoever leaves while it arrives', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-01-10T22:30:00+05:30'))
  await page.goto('/')
  const sky = page.locator('home-sky')
  await expect(sky).toHaveAttribute('data-scrubbing')
  await page.locator('.main-nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/now/)
  await expect(sky).not.toHaveAttribute('data-scrubbing')
  await expect(page.locator('html')).toHaveAttribute('data-night')
})

test('the song on the homepage keeps its place while the hours go by', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-01-10T22:30:00+05:30'))
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: {
          temperature_2m: 27,
          weather_code: 2,
          is_day: 0,
          cloud_cover: 45,
        },
      },
    })
  )
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            {
              listened_at: 1768060000,
              track_metadata: {
                track_name: 'Minungum Minnaminunge (Duet Version)',
                artist_name:
                  'Jim, Biby, Eldhose, Justin, M.G. Sreekumar, & Sreya Jayadeep',
              },
            },
          ],
        },
      },
    })
  )
  await page.goto('/')
  const weather = page.locator('day-arc [data-part="weather"]')
  const song = page.locator('day-arc [data-part="music"]')
  await expect(song).toBeVisible()
  const place = async () => {
    const { x, width } = (await song.boundingBox())!
    return [Math.round(x), Math.round(width)]
  }
  // A short word on the way, and a long line in the end.
  await expect(weather).toHaveText('night in Kerala')
  const before = await place()
  await expect(weather).toContainText('partly cloudy', { timeout: 10_000 })
  expect(await place()).toEqual(before)

  await page.locator('day-arc input').fill('720')
  await expect(weather).toHaveText('midday in Kerala')
  expect(await place()).toEqual(before)
})

test('weather and song mirror each other, however long a song is called', async ({
  page,
}) => {
  let song = ['', '']
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            { track_metadata: { track_name: song[0], artist_name: song[1] } },
          ],
        },
      },
    })
  )
  /** Where the row and its parts are, in whole pixels. */
  const measure = () =>
    page.locator('day-arc .readout').evaluate((row) => {
      const { left, right, top } = row.getBoundingClientRect()
      const box = (part: string) =>
        row.querySelector(part)!.getBoundingClientRect()
      const icon = box('.readout-icon')
      return {
        weatherFromLeft: Math.round(box('.readout-item').left - left),
        iconFromRight: Math.round(right - icon.right),
        iconFromTop: Math.round(icon.top - top),
        // Its light is as tall as it is.
        iconIsRound: Math.abs(icon.width - icon.height) < 1,
        statusFromIcon: Math.round(icon.left - box('.song-when').right),
      }
    })
  const looks: Awaited<ReturnType<typeof measure>>[] = []
  for (song of [
    ['Yellow', 'Coldplay'],
    ['Theerame', 'Sushin Shyam, K. S. Chithra, & Sooraj Santhosh'],
    ['A title that goes on and on '.repeat(3), 'Many a singer, '.repeat(9)],
  ]) {
    await page.goto('/')
    await expect(page.locator('day-arc [data-part="music"] a')).toHaveText(
      song[0]!.trim()
    )
    looks.push(await measure())
  }
  expect(looks[0]).toMatchObject({ weatherFromLeft: 0, iconIsRound: true })
  expect(Math.abs(looks[0]!.iconFromRight)).toBeLessThanOrEqual(3)
  expect(looks[1]).toEqual(looks[0])
  expect(looks[2]).toEqual(looks[0])
})

test('every icon on the homepage starts where the text does', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            {
              track_metadata: { track_name: 'Yellow', artist_name: 'Coldplay' },
            },
          ],
        },
      },
    })
  )
  await page.goto('/')
  await expect(page.locator("[data-part='music']")).toBeVisible()
  // Black on white, without the lights around it: only what is drawn counts, not
  // the empty rim of its box.
  await page.addStyleTag({
    content: `home-sky, music-icon::before { display: none !important }
      body, body * { background-color: #fff }
      .readout [class*='i-'] { background-color: currentColor; color: #000 }`,
  })
  const column = (await page.locator('article').boundingBox())!.x
  /** How far from the edge of the text an icon starts to be drawn. */
  const getInset = async (icon: string) => {
    const { y, height } = (await page.locator(icon).boundingBox())!
    const clip = { x: column - 12, y, width: 60, height }
    const { data, info } = await sharp(await page.screenshot({ clip }))
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const drawn = [...data.keys()].filter((i) => data[i]! < 160)
    return Math.min(...drawn.map((i) => i % info.width)) - 12
  }
  const insets: Record<string, number> = {}
  for (const name of ['clear-day', 'clear-night', 'overcast', 'rain'])
    for (const isAnimated of [true, false]) {
      const still = { overcast: 'cloud', rain: 'cloud-rain' }[name]
      const icon = isAnimated
        ? `i-meteocons-${name}?mask weather-animated`
        : `i-ph-${still ?? (name === 'clear-day' ? 'sun' : 'moon-stars')}-duotone`
      await page
        .locator("[data-part='weather-icon']")
        .evaluate((el, icon) => el.setAttribute('class', icon), icon)
      insets[icon] = await getInset("[data-part='weather-icon']")
    }
  for (const isPlaying of [true, false]) {
    await page
      .locator('.readout-icon')
      .evaluate((el, on) => el.toggleAttribute('data-playing', on), isPlaying)
    insets[isPlaying ? 'record' : 'notes'] = await getInset('.readout-icon')
  }
  const crooked = Object.entries(insets).filter(([, x]) => !(Math.abs(x) <= 3))
  expect(crooked).toEqual([])
})

for (const width of [390, 1280])
  test(`a song that arrives late moves nothing below it at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    const gate = Promise.withResolvers<void>()
    await page.route('https://api.listenbrainz.org/**', async (route) => {
      await gate.promise
      await route.fulfill({
        json: {
          payload: {
            listens: [
              {
                track_metadata: {
                  track_name: 'Kanninima Neele',
                  artist_name: 'Gopi Sundar, Shreya Ghoshal, Narayanan Example',
                },
              },
            ],
          },
        },
      })
    })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    const top = () =>
      page.locator('article').evaluate((el) => el.getBoundingClientRect().top)
    const before = await top()
    gate.resolve()
    await expect(page.locator("[data-part='music']")).toBeVisible()
    expect(await top()).toBe(before)
  })

test('a long song that follows a short one lets the page glide down', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  let song = ['Yellow', 'Coldplay']
  await page.addInitScript(() => {
    const { animate } = Element.prototype
    Element.prototype.animate = function (keyframes, options) {
      if (this.matches('.readout')) Object.assign(window, { glide: keyframes })
      return animate.call(this, keyframes, options)
    }
  })
  await page.clock.install()
  await page.route('https://api.listenbrainz.org/**', (route) =>
    route.fulfill({
      json: {
        payload: {
          listens: [
            { track_metadata: { track_name: song[0], artist_name: song[1] } },
          ],
        },
      },
    })
  )
  await page.goto('/')
  const row = page.locator('day-arc .readout')
  await expect(row).toContainText('Yellow')
  song = ['A title that goes on and on '.repeat(3), 'Many a singer, '.repeat(9)]
  // In steps shorter than the 10 seconds after which a request is given up.
  await expect(async () => {
    await page.clock.runFor(8000)
    await expect(row).toContainText('Many a singer', { timeout: 200 })
  }).toPass({ intervals: [20], timeout: 10_000 })
  const [from, to] = await page.evaluate(
    () => (window as unknown as { glide: { height: string }[] }).glide
  )
  expect(parseFloat(to!.height)).toBeGreaterThan(parseFloat(from!.height) + 20)
  await expect
    .poll(async () => (await row.boundingBox())!.height)
    .toBeCloseTo(parseFloat(to!.height), 0)
})

for (const [path, part, start, artist] of [
  ['/', 'day-arc .readout', null, 'Coldplay'],
  ['/', 'day-arc .readout', 'Yellow', 'Many a singer, '.repeat(9)],
  ['/now/', '.now-playing-widget', 'Yellow', 'Many a singer, '.repeat(9)],
] as const)
  test(`a song glides in on ${path} after ${start ?? 'none'}, never over what is below it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 1000 })
    let title: string | null = start
    // Every glide stops halfway, to be looked at.
    await page.addInitScript((part) => {
      const { animate } = Element.prototype
      Element.prototype.animate = function (keyframes, options) {
        const animation = animate.call(this, keyframes, options)
        if (this.matches(part)) {
          animation.pause()
          animation.currentTime = 300
          Object.assign(window, { glide: animation })
        }
        return animation
      }
    }, part)
    await page.clock.install()
    await page.route('https://api.listenbrainz.org/**', (route) =>
      title
        ? route.fulfill({
            json: {
              payload: {
                listens: [
                  {
                    track_metadata: {
                      track_name: title,
                      artist_name: title === start ? 'Coldplay' : artist,
                    },
                  },
                ],
              },
            },
          })
        : route.abort()
    )
    await page.goto(path)
    const row = page.locator(part)
    if (start) await expect(row).toContainText(start)
    else await expect(page.locator('day-arc')).toHaveAttribute('data-songless')
    // The arrival itself is a glide as well: let it end.
    const end = () =>
      page.evaluate(() => {
        const { glide } = window as unknown as { glide?: Animation }
        glide?.finish()
        Object.assign(window, { glide: undefined })
      })
    await end()
    const before = (await row.boundingBox())!.height

    title = 'The next one'
    await expect(async () => {
      await page.clock.runFor(8000)
      await expect(row).toContainText('The next one', { timeout: 200 })
    }).toPass({ intervals: [20], timeout: 10_000 })
    const halfway = (await row.boundingBox())!.height
    const isCovered = await row.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el.querySelector('.song-when')!)
      const { left, top, height } = range.getBoundingClientRect()
      return el.contains(document.elementFromPoint(left + 20, top + height / 2))
    })
    await end()
    const after = (await row.boundingBox())!.height
    expect(after).toBeGreaterThan(before + 20)
    expect(halfway).toBeCloseTo((before + after) / 2, 0)
    expect(isCovered).toBe(false)
  })

test('without a song or the weather there is no hole, and the time stays put', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const row = page.locator('day-arc .readout')
  await expect(page.locator('day-arc')).toHaveAttribute('data-songless')
  expect((await row.boundingBox())!.height).toBeLessThan(50)
  await expect(page.locator("[data-part='weather-icon']")).toBeVisible()
})

const TWELVE = [
  ...['One', 'Two', 'Three', 'Four', 'Five', 'Six'],
  ...['Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'],
]
/** Names of every shape: they come from YouTube and phones as they are. Some are shown
    without what an upload added to them. */
const SONGS: [title: string, artist: string, shown?: [string, string]][] = [
  ['Kanninima Neele', 'Gopi Sundar, Shreya Ghoshal, Narayanan Example'],
  ['Yellow', 'Coldplay'],
  ['7', 'U2'],
  ['Theerame', 'Sushin Shyam, K. S. Chithra, & Sooraj Santhosh'],
  [
    'Minungum Minnaminunge (Duet Version)',
    'Jim, Biby, Eldhose, Justin, M.G. Sreekumar, & Sreya Jayadeep',
  ],
  [
    'Angu Vaana Konilu (From "ARM")',
    'Dhibu Ninan Thomas, Vaikom Vijayalakshmi, & Manu Manjith',
  ],
  [
    'Kanninima Neele - Official Video Song | Film Name | Actor One, Actor Two | 4K Remastered',
    'Some Music Label Malayalam',
    ['Kanninima Neele', 'Some Music Label Malayalam'],
  ],
  ['Punchiri Thanjum', 'Bijibal - Topic', ['Punchiri Thanjum', 'Bijibal']],
  [
    'A very long live version title (Live at the Royal Albert Hall, London, 2011) [Remastered 2021]',
    'Adele',
  ],
  ['കണ്ണിനിമ നീളെ', 'ഗോപി സുന്ദർ, ശ്രേയ ഘോഷാൽ'],
  ['கண்ணம்மா (Kannamma)', 'சந்தோஷ் நாராயணன், Pradeep Kumar'],
  ['夜に駆ける 夜に駆ける 夜に駆ける', 'YOASOBI'],
  ['نسم علينا الهوى', 'فيروز'],
  ['🔥 LoFi Beats to Code / Relax to 🎧 24/7', 'DJ <b>Not Bold</b> & Friends'],
  [
    'Supercalifragilisticexpialidocious_FINAL_v2_1080p_x264_AAC',
    'averylongchannelnamewithoutanyspacesatall',
  ],
  ['A Posse Cut', TWELVE.map((name) => `Artist ${name}`).join(', ')],
  ['Some Title', ''],
  // Only these two are too long to be shown whole.
  ['An endless title '.repeat(18).slice(0, 300), 'Many a singer, '.repeat(20)],
  ['題'.repeat(300), 'x'.repeat(300)],
]
const ABSURD = 200
/** Phones, tablets, desktops, and either side of where a layout changes: the
    homepage's row at 38rem of text, the boxes on Now at 48rem. */
const WIDTHS = [
  ...[320, 344, 360, 375, 390, 412, 430, 480, 600, 660, 664, 668, 672, 676],
  ...[680, 767, 768, 820, 844, 1024, 1280, 1920],
]

for (const [path, parts] of [
  [
    '/',
    {
      row: '.readout',
      weather: "[data-part='weather']",
      song: "[data-part='music']",
      title: "[data-part='music'] a",
      others: [
        "[data-part='weather-icon']",
        '.readout-item:first-child .readout-text',
      ],
    },
  ],
  [
    '/now/',
    {
      row: '.pill-group',
      weather: '.lw-weather',
      song: '.now-playing-widget',
      title: '#np-track',
      others: ['.lw-icon', '.lw-pill .pill-stack'],
    },
  ],
] as const)
  for (const playing of [false, true])
    test(`any song fits at any width on ${path} (playing: ${playing})`, async ({
      page,
    }) => {
      let song = SONGS[0]!
      const sizes = WIDTHS.map((width): [number, number] => [width, 100])
      // On Now, the clock next to the song is too wide for this already.
      if (path === '/') sizes.push([390, 200], [768, 200], [1280, 200])
      await page.clock.install()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.route('https://api.listenbrainz.org/**', (route) => {
        const isAnswer = playing || !route.request().url().endsWith('now')
        const listen = {
          listened_at: 1,
          track_metadata: { track_name: song[0], artist_name: song[1] },
        }
        return route.fulfill({
          json: { payload: { listens: isAnswer ? [listen] : [] } },
        })
      })
      await page.route('https://api.open-meteo.com/**', (route) =>
        route.fulfill({
          json: {
            current: {
              ...{ temperature_2m: 27, weather_code: 2 },
              ...{ is_day: 0, cloud_cover: 45 },
            },
          },
        })
      )
      // In a frame, which can be given every width without asking the browser for a
      // new window each time.
      await page.route('**/frame', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<iframe src="${path}" style="border: 0; height: 800px"></iframe>`,
        })
      )
      await page.goto('/frame')
      const site = page.frames()[1]!
      await expect(site.locator(parts.song)).toBeAttached()
      // The sky would be drawn anew at every width.
      await site.addStyleTag({ content: 'home-sky { display: none }' })
      await site.evaluate(() => document.fonts.ready)
      const problems: string[] = []
      for (song of SONGS) {
        // Each is swapped in while the page is open, as when a song ends. In steps
        // shorter than the 10 seconds after which a request is given up.
        await expect(async () => {
          await page.clock.runFor(8000)
          const start = (song[2] ?? song)[0].slice(0, 20).trim()
          expect(await site.locator(parts.title).textContent()).toContain(start)
        }).toPass({ intervals: [20], timeout: 10_000 })
        const found = await site.evaluate(
          ({ parts, song, shown, isAbsurd, playing, sizes }) => {
            const find = (part: string) =>
              document.querySelector<HTMLElement>(part)!
            const problemsAt = ([width, text]: [number, number]) => {
              window.frameElement!.setAttribute('width', String(width))
              document.documentElement.style.fontSize = `${text}%`
              const problems: string[] = []
              const check = (ok: boolean, problem: string) => {
                if (!ok) problems.push(problem)
              }
              /** Where the words are, not the box around them. */
              const linesOf = (el: Element) => {
                const range = document.createRange()
                range.selectNodeContents(el)
                return [...range.getClientRects()].filter((r) => r.width > 0)
              }
              const title = find(parts.title)
              const line = find(`${parts.song} .song-by`)
              const names = [...line.querySelectorAll('bdi')]
              const status = find(`${parts.song} .song-when`)
              const column = find('article').getBoundingClientRect()
              const row = find(parts.row).getBoundingClientRect()
              const icon = find(
                `${parts.song} music-icon`
              ).getBoundingClientRect()
              // With text twice as large, the menu is too wide already.
              check(
                text > 100 ||
                  document.documentElement.scrollWidth <= innerWidth,
                'page scrolls sideways'
              )

              const words = [
                linesOf(title),
                names.flatMap(linesOf),
                linesOf(status),
              ]
              for (const { left, right } of words.flat())
                check(
                  left >= Math.max(column.left, row.left) - 1 &&
                    right <= Math.min(column.right, row.right) + 1,
                  'words outside the text column'
                )

              const boxes = [
                [icon],
                ...words,
                ...parts.others.map((part) =>
                  part.includes('icon')
                    ? [find(part).getBoundingClientRect()]
                    : linesOf(find(part))
                ),
              ]
              const overlap = (a: DOMRect, b: DOMRect) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4
              boxes.forEach((some, i) => {
                for (const others of boxes.slice(i + 1))
                  check(
                    !some.some((a) => others.some((b) => overlap(a, b))),
                    'parts overlap'
                  )
              })

              check(
                status.innerText.includes(playing ? 'Now playing' : 'd ago'),
                'status incomplete'
              )
              check(words[2]!.length > 0, 'status hidden')
              check(
                words[2]!.every(
                  ({ top }) => Math.abs(top - words[2]![0]!.top) < 6
                ),
                'status broken in two'
              )
              // Never behind a dot at the start of a line: next to the last name, or
              // below it where the dot is out of sight.
              const last = words[1]!.at(-1)
              const dot = status.querySelector('.song-dot')
              const edge = line.getBoundingClientRect().left
              check(!last === !dot, 'dot without a name')
              check(
                !last ||
                  Math.abs(last.bottom - words[2]![0]!.bottom) < 6 ||
                  dot!.getBoundingClientRect().right <= edge + 1,
                'status behind a lonely dot'
              )

              // Cut by a box, or by us.
              for (const [name, el, inPage, whole] of [
                ['title', title, title.textContent!, shown[0]],
                [
                  'artist',
                  line,
                  names.map((el) => el.textContent).join(' '),
                  shown[1],
                ],
              ] as const) {
                let box: HTMLElement | null = el
                for (; box && box !== document.body; box = box.parentElement)
                  if (getComputedStyle(box).overflow !== 'visible')
                    check(
                      box.scrollWidth <= box.clientWidth &&
                        box.scrollHeight <= box.clientHeight + 1,
                      `${name} cut off`
                    )
                const isWhole =
                  inPage.replaceAll('\u200b', '').trim() === whole.trim()
                check(isWhole || isAbsurd, `${name} not whole`)
              }

              const weather = find(parts.weather)
              const forecast = weather.textContent
              const place = () => linesOf(title)[0]!.left
              const before = place()
              weather.textContent = 'night'
              check(place() === before, 'the weather moves the song')
              weather.textContent = forecast
              return [...new Set(problems)].map(
                (problem) =>
                  `${width}px, ${text}% text, ${song[0].slice(0, 24)}: ${problem}`
              )
            }
            return sizes.flatMap(problemsAt)
          },
          {
            ...{ parts, song, playing, sizes },
            shown: song[2] ?? ([song[0], song[1]] as const),
            isAbsurd: song[0].length > ABSURD,
          }
        )
        problems.push(...found)
      }
      expect(problems).toEqual([])
    })

test('the sky is simply there with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-01-10T22:30:00+05:30'))
  await page.goto('/')
  await expect(page.locator('day-arc [data-part="time"]')).toHaveText(
    '10:30 pm'
  )
  await expect(page.locator('home-sky')).not.toHaveAttribute('data-scrubbing')
})

for (const width of [320, 412, 1280])
  test(`the homepage photo lines up with the text at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const photo = page.locator('.photo-post img')
    await expect(photo).toBeVisible()
    const text = (await page.locator('.recent-posts').boundingBox())!
    const box = (await photo.boundingBox())!
    expect(box.x).toBeCloseTo(text.x, 0)
    expect(box.width).toBeCloseTo(text.width, 0)
    // Taller on phones, where the desktop strip would be too thin.
    expect(box.width / box.height).toBeCloseTo(width < 640 ? 3 / 2 : 21 / 9, 1)
    await expect(photo).not.toHaveCSS('border-radius', '0px')
  })

test('the logo is written, erased and written again, across pages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.install()
  await page.goto('/blog/')
  const letters = page.locator('.logo-fill')
  const strokes = page.locator('.logo-strokes path:visible')
  // Looked at once each time, as the clock goes on while a check waits.
  const isFilled = () =>
    letters.evaluate((path) => getComputedStyle(path).opacity === '1')
  await page.clock.runFor(7000)
  expect(await isFilled()).toBe(true)

  // The next page has the same logo, and doesn't start over.
  await page.locator('.main-nav a[href="/uses/"]').first().click()
  await expect(page).toHaveURL(/\/uses\/$/)
  expect(await isFilled()).toBe(true)

  // It is erased, and written again.
  let erased = false
  for (let i = 0; i < 40 && !erased; i++) {
    await page.clock.runFor(250)
    erased = (await strokes.count()) === 0
  }
  expect(erased).toBe(true)
  await page.clock.runFor(7500)
  expect(await isFilled()).toBe(true)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.runFor(8000)
  expect(await isFilled()).toBe(true)
  expect(await strokes.count()).toBe(0)
})

test('the sky arrives through the weather there was, from a single request', async ({
  page,
}) => {
  const now = new Date('2026-01-10T22:30:00+05:30')
  await page.clock.setFixedTime(now)
  let requests = 0
  await page.route('https://api.open-meteo.com/**', (route) => {
    requests++
    // Rain until half past seven, and a clear night since.
    const hours = Array.from({ length: 12 }, (_, i) => 11 - i)
    return route.fulfill({
      json: {
        current: {
          temperature_2m: 25,
          weather_code: 0,
          is_day: 0,
          cloud_cover: 0,
        },
        hourly: {
          time: hours.map((ago) => now.getTime() / 1000 - ago * 3600),
          temperature_2m: hours.map((ago) => (ago >= 3 ? 21 : 25)),
          weather_code: hours.map((ago) => (ago >= 3 ? 63 : 0)),
          cloud_cover: hours.map((ago) => (ago >= 3 ? 95 : 0)),
        },
      },
    })
  })
  await page.goto('/')
  const words = page.locator('day-arc [data-part="weather"]')
  const icon = page.locator('day-arc [data-part="weather-icon"]')
  const rain = page.locator('.sky-rain')
  await expect(words).toHaveText('21° and raining in Kerala')
  await expect(icon).toHaveClass(/rain/)
  await expect(rain).toBeVisible()
  await expect(words).toHaveText('25° and clear in Kerala', { timeout: 10_000 })
  await expect(icon).toHaveClass(/clear-night/)
  await expect(rain).toBeHidden()
  expect(requests).toBe(1)

  // Back to half past five by hand: it rains there too. Later today nobody knows.
  const sun = page.locator('day-arc input')
  await sun.fill('1050')
  await expect(words).toHaveText('21° and raining in Kerala')
  await expect(rain).toBeVisible()
  await sun.fill('1435')
  await expect(words).toHaveText('night in Kerala')
  await expect(rain).toBeHidden()
})
