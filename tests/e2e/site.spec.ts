import { expect, test } from '@playwright/test'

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
      await route.fulfill({ json: responseBody('New track '.repeat(16)) })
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
  await expect(track).toHaveText('New track '.repeat(16))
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
  const title = page.locator('#np-track')
  await expect(title).toHaveCSS('text-overflow', 'ellipsis')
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
  await page.clock.runFor(1000)
  const title = page.locator('#np-track')
  await expect(title).toHaveText('A long playing track '.repeat(8))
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

test('a long recently played title stays still', async ({ page }) => {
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
                    track_name: 'Old song '.repeat(20),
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
  await expect(title).toContainText('Old song')
  await expect(title).toHaveCSS('text-overflow', 'ellipsis')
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
  await expect(artist).toHaveCSS('text-overflow', 'ellipsis')
  expect(await artist.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true
  )
  await expect(page.getByText('Now playing', { exact: true })).toBeInViewport()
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
    for (const part of [
      '.footer-copyright',
      '.footer-built',
      '.footer-commit',
    ]) {
      // The words themselves: a box can be wider than what it holds.
      const { left, right, middle } = await page
        .locator(part)
        .evaluate((el) => {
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
  await expect(weather).toHaveText('night')
  const before = await place()
  await expect(weather).toContainText('partly cloudy', { timeout: 10_000 })
  expect(await place()).toEqual(before)

  await page.locator('day-arc input').fill('720')
  await expect(weather).toHaveText('midday')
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
      const { left, right } = row.getBoundingClientRect()
      const box = (part: string) =>
        row.querySelector(part)!.getBoundingClientRect()
      const [icon, when] = [box('.readout-icon'), box('[data-part="when"]')]
      return {
        weatherFromLeft: Math.round(box('.readout-item').left - left),
        iconFromRight: Math.round(right - icon.right),
        whenIsShown: when.width > 40 && when.right <= icon.left,
        height: Math.round(box('[data-part="music"]').height),
      }
    })
  const looks: Awaited<ReturnType<typeof measure>>[] = []
  for (song of [
    ['Yellow', 'Coldplay'],
    ['Theerame', 'Sushin Shyam, K. S. Chithra, & Sooraj Santhosh'],
    ['A title that goes on and on '.repeat(4), 'Many a singer, '.repeat(9)],
  ]) {
    await page.goto('/')
    await expect(page.locator('day-arc [data-part="music"] a')).toHaveText(
      song[0]!.trim()
    )
    looks.push(await measure())
  }
  expect(looks[0]).toMatchObject({ weatherFromLeft: 0, whenIsShown: true })
  expect(Math.abs(looks[0]!.iconFromRight)).toBeLessThanOrEqual(3)
  expect(looks[1]).toEqual(looks[0])
  expect(looks[2]).toEqual(looks[0])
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
