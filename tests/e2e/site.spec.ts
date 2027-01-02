import { loadImages } from '../../scripts/look-capture'
import { pagesOf } from '../../scripts/pages'
import { expect, playSongs, setWeather, test } from './world'

const POST = '/blog/2025/homelab-printer/'

for (const path of pagesOf('dist'))
  test(`nothing on ${path} sticks out, or ends up under a button`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await playSongs(page, () => ({ title: 'Song', artist: 'Artist' }))
    const response = await page.goto(path)
    if (path !== '/404.html') expect(response?.status()).toBe(200)
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const scrolled = await page.evaluate(() => {
        const top = document.documentElement.scrollHeight
        window.scrollTo({ top, behavior: 'instant' })
        return window.scrollY
      })
      const button = page.locator('#to-top-button')
      if (scrolled > 300) await expect(button).toBeVisible()
      const problems = await button.evaluate((button) => {
        const corner = button.getBoundingClientRect()
        // Without it, its box is a point at the top left.
        const isThere = button.checkVisibility()
        const found = new Set<string>()
        const texts = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT
        )
        while (texts.nextNode()) {
          const text = texts.currentNode
          const el = text.parentElement!
          if (!text.textContent!.trim()) continue
          if (!el.checkVisibility() || el.closest('.sr-only, button')) continue
          const range = document.createRange()
          range.selectNodeContents(text)
          // What boxes cut off on purpose, such as code that scrolls, doesn't count.
          const cuts: DOMRect[] = []
          for (let box = el; box !== document.body; box = box.parentElement!)
            if (getComputedStyle(box).overflow !== 'visible')
              cuts.push(box.getBoundingClientRect())
          for (const line of range.getClientRects()) {
            const shown = [line, ...cuts]
            const left = Math.max(...shown.map((rect) => rect.left))
            const right = Math.min(...shown.map((rect) => rect.right))
            const top = Math.max(...shown.map((rect) => rect.top))
            const bottom = Math.min(...shown.map((rect) => rect.bottom))
            if (left >= right || top >= bottom) continue
            if (left < -1 || right > document.documentElement.clientWidth + 1)
              found.add(`off the screen: ${text.textContent}`)
            // Only its round edge is that close.
            const gap = 6
            if (
              isThere &&
              right > corner.left + gap &&
              bottom > corner.top + gap &&
              top < corner.bottom - gap
            )
              found.add(`under the button: ${text.textContent}`)
          }
        }
        return [...found]
      })
      // Only this link with a new-tab arrow is known to overflow.
      const known =
        path === '/blog/2024/cs50/' && width === 320
          ? 'off the screen: Linear Algebra lectures by Gilbert Strang'
          : null
      expect(
        problems.filter((problem) => problem !== known),
        `at ${width}px`
      ).toEqual([])
    }
  })

test('large browser fonts leave the webring links clickable and the weather readable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const session = await page.context().newCDPSession(page)
  await session.send('Page.setFontSizes', { fontSizes: { standard: 20 } })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const next = page.getByRole('link', {
    name: 'Next site in the IndieWeb Webring',
  })
  for (const width of [480, 800]) {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })
    )
    await expect(page.locator('#to-top-button')).toBeVisible()
    await expect
      .poll(() =>
        next.evaluate((link) => {
          const { x, y, width, height } = link.getBoundingClientRect()
          return link.contains(
            document.elementFromPoint(x + width / 2, y + height / 2)
          )
        })
      )
      .toBe(true)
  }
  await page.setViewportSize({ width: 768, height: 800 })
  await setWeather(page, { weather_code: 95, cloud_cover: 100 })
  await page.goto('/now/')
  const weather = page.locator('.lw-weather')
  await expect(weather).toContainText('27°')
  await page.evaluate(() => document.fonts.ready)
  expect(await weather.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
})

test('the first Tab offers a visible shortcut past navigation', async ({
  page,
}) => {
  await page.goto('/blog/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport({ ratio: 1 })
  await expect(skip).toHaveCSS('opacity', '1')
})

test('nothing moves on its own for who prefers less motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await playSongs(page, () => ({
    title: 'A long playing track '.repeat(5),
    artist: 'Artist',
  }))
  for (const path of ['/', '/now/', POST]) {
    await page.goto(path)
    if (path !== POST)
      await expect(page.locator('music-icon[data-playing]')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() =>
          document
            .getAnimations()
            .filter((animation) => animation.playState === 'running')
            .map(({ effect }) => {
              const { target, pseudoElement } = effect as KeyframeEffect
              return `${target?.className} ${pseudoElement ?? ''}`
            })
        )
      )
      .toEqual([])
  }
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

for (const { panel, opener, outside } of [
  { panel: '#nav-panel', opener: 'Navigation', outside: 2 },
  { panel: '#tag-panel', opener: 'Filter by tag', outside: 2 },
  { panel: '#search-panel', opener: 'Search', outside: 840 },
])
  test(`${panel} closes, and opens again`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/blog/')
    const button = page.getByRole('button', { name: opener }).first()
    const sheet = page.locator(panel)
    // Let each slide finish: closing one that had was what used to break.
    const settle = () =>
      sheet.evaluate((el) =>
        Promise.all(el.getAnimations().map((slide) => slide.finished))
      )
    const close = [
      () => page.mouse.click(2, outside),
      () => page.keyboard.press('Escape'),
    ]
    for (const closeIt of close) {
      await button.click()
      await settle()
      await expect(sheet).toBeInViewport({ ratio: 0.9 })
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await closeIt()
      await expect(sheet).toBeHidden()
      await expect(page.locator('#backdrop')).toBeHidden()
      await expect(button).toHaveAttribute('aria-expanded', 'false')
    }
    // Opened again while still sliding away.
    await button.click()
    await settle()
    await page.locator('#backdrop').dispatchEvent('click')
    await button.dispatchEvent('click')
    await settle()
    await page.waitForTimeout(500)
    await expect(sheet).toBeInViewport({ ratio: 0.9 })
    await expect(page.locator('#backdrop')).toBeVisible()
  })

test('search finds a post, and marks the words in it', async ({ page }) => {
  await page.goto('/')
  await page.locator('#search-switch').click()
  const indexRequest = page.waitForRequest('**/pagefind/pagefind.js')
  const delayed = Promise.withResolvers<void>()
  await page.route('**/pagefind/pagefind.js', async (route) => {
    await delayed.promise
    await route.continue()
  })
  // Results of what was typed first may come last.
  await page.locator('#search-input').fill('unfinished query')
  await indexRequest
  await page.locator('#search-input').fill('linux')
  delayed.resolve()
  const result = page.locator('#search-content a').first()
  await expect(result).toHaveAttribute('href', /autologin-in-linux/)
  await result.click({ modifiers: ['ControlOrMeta'] })
  await expect(page.locator('#search-panel')).toBeVisible()
  await expect(page.locator('#search-switch')).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  await result.click()
  await expect(page.locator('mark.pagefind-highlight').first()).toBeVisible()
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

test('a theme change survives navigation when storage is readable but full', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'dark')
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage is full', 'QuotaExceededError')
    }
  })
  await page.goto('/blog/')
  await page.getByRole('switch', { name: 'Dark mode' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.locator('nav a[href="/now/"]').first().click()
  await expect(page.locator('.now-playing-widget')).toBeVisible()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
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

test('the line across the top says how far a post has been read', async ({
  page,
}) => {
  await page.goto(POST)
  const sun = page.locator('#reading-progress .sun')
  await expect(sun).toHaveCSS('opacity', '0')
  const line = page.locator('#reading-progress .line')
  for (const share of [0.3, 1]) {
    await page.evaluate((share) => {
      const { scrollHeight, clientHeight } = document.documentElement
      const top = (scrollHeight - clientHeight) * share
      window.scrollTo({ top, behavior: 'instant' })
    }, share)
    await expect
      .poll(() =>
        line.evaluate((el) => el.getBoundingClientRect().width / innerWidth)
      )
      .toBeCloseTo(share, 1)
  }
  await expect(sun).toBeInViewport({ ratio: 1 })
})

test('the contents mark the part being read, also after a jump', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(POST)
  await loadImages(page)
  const marked = page.locator('#toc-sidebar a[aria-current]')
  const parts = page.locator('article h2[id]')
  // Into the middle of a part, with no heading near.
  const jumpInto = (part: number) =>
    parts.nth(part).evaluate((heading) => {
      const top = heading.getBoundingClientRect().top + window.scrollY + 250
      window.scrollTo({ top, behavior: 'instant' })
    })
  for (const part of [2, 0]) {
    await jumpInto(part)
    const href = `#${await parts.nth(part).getAttribute('id')}`
    await expect(marked).toHaveAttribute('href', href)
    if (part === 2) {
      await page.reload()
      // Scroll restoration can land in another section as lazy images load.
      // The marker should follow the section the reader actually sees.
      await loadImages(page)
      const reading = await page
        .locator('article :is(h2,h3,h4)[id]')
        .evaluateAll(
          (headings) =>
            headings.findLast(
              (h) => h.getBoundingClientRect().top <= innerHeight / 4
            )?.id
        )
      expect(reading).toBeTruthy()
      await expect(marked).toHaveAttribute('href', `#${reading}`)
    }
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(marked).toHaveCount(0)
  // At odd heights a heading can cross the observer's rounded boundary
  // without crossing a separately computed fractional one.
  await page.setViewportSize({ width: 1280, height: 803 })
  const first = parts.first()
  await first.evaluate((heading) => {
    const top = heading.getBoundingClientRect().top + scrollY
    heading.style.transform = `translateY(${Math.ceil(top) - top}px)`
    window.scrollTo({ top: Math.ceil(top) - 201, behavior: 'instant' })
  })
  await expect(marked).toHaveAttribute(
    'href',
    `#${await first.getAttribute('id')}`
  )
  await page.setViewportSize({ width: 1280, height: 640 })
  await expect(marked).toHaveCount(0)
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
})

test('search engines are told who writes this, and where else to find them', async ({
  page,
}) => {
  const read = async (path: string) => {
    await page.goto(path)
    const data = await page
      .locator('script[type="application/ld+json"]')
      .textContent()
    return JSON.parse(data!)
  }
  const home = await read('/')
  const person = home['@graph'].find(
    (thing: { '@type': string }) => thing['@type'] === 'Person'
  )
  expect(person).toMatchObject({
    name: 'Devadathan M B',
    sameAs: [
      'https://github.com/devadathanmb',
      'https://www.linkedin.com/in/devadathanmb/',
    ],
  })
  expect((await read(POST)).author['@id']).toBe(person['@id'])
})

test('feed readers get whole posts, with code and pictures', async ({
  page,
  request,
}) => {
  const feed = await (await request.get('/rss.xml')).text()
  const { html, addresses } = await page.evaluate(
    ([feed, post]) => {
      const item = [
        ...new DOMParser()
          .parseFromString(feed!, 'text/xml')
          .querySelectorAll('item'),
      ].find((item) => item.querySelector('link')!.textContent!.includes(post!))
      const html =
        item!.getElementsByTagName('content:encoded')[0]!.textContent!
      const body = new DOMParser().parseFromString(html, 'text/html')
      const addresses = [...body.querySelectorAll('[src], [href]')].map(
        (el) => el.getAttribute('src') ?? el.getAttribute('href')!
      )
      return { html, addresses }
    },
    [feed, POST]
  )
  expect(html).toContain('<pre><code')
  expect(html).toContain('/etc/cups/cupsd.conf')
  // Outside this site, an address without the domain leads nowhere.
  expect(addresses.length).toBeGreaterThan(5)
  for (const address of addresses)
    expect(address).toMatch(/^(https?:|mailto:|#)/)
  const pictures = addresses.filter((address) => address.includes('/_astro/'))
  expect(pictures).toHaveLength(5)
  for (const picture of pictures)
    expect((await request.get(new URL(picture).pathname)).ok()).toBe(true)
})

test('every post is there as Markdown', async ({ page, request }) => {
  const posts = pagesOf('dist').filter((path) =>
    /^\/(blog|thoughts)\/./.test(path)
  )
  expect(posts.length).toBeGreaterThan(5)
  for (const path of posts) {
    const response = await request.get(path.replace(/\/$/, '.md'))
    const text = await response.text()
    expect(text, path).toMatch(/^# \S/)
    expect(text, path).not.toContain('@/assets')
    // What is commented out in a post was never meant to be read.
    expect(text, path).not.toContain('<!--')
  }
  await page.goto(POST)
  const markdown = page.locator('link[type="text/markdown"][rel="alternate"]')
  await expect(markdown).toHaveAttribute('href', POST.replace(/\/$/, '.md'))
})

test('what llms.txt points to on this site is there', async ({ request }) => {
  const text = await (await request.get('/llms.txt')).text()
  const addresses = text.match(/https:\/\/devadathanmb\.in[^\s)]*/g)!
  expect(addresses.length).toBeGreaterThan(5)
  for (const address of addresses)
    expect((await request.get(new URL(address).pathname)).ok(), address).toBe(
      true
    )
})
