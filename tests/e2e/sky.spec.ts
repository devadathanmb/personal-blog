import sharp from 'sharp'

import { expect, setWeather, test } from './world'

import type { Page } from './world'

const NIGHT = new Date('2026-01-10T22:30:00+05:30')

test('the sky arrives through the weather there was, from a single request', async ({
  page,
}) => {
  const now = NIGHT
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
  await expect(page.locator('.sky-light')).toHaveCSS('opacity', '1')
  const words = page.locator('day-arc [data-part="weather"]')
  const icon = page.locator('day-arc [data-part="weather-icon"]')
  const rain = page.locator('.sky-rain')
  await expect(words).toHaveText('21° and raining in Kerala')
  await expect(icon).toHaveClass(/rain/)
  await expect(rain).toBeVisible()
  await expect(words).toHaveText('25° and clear in Kerala', { timeout: 10_000 })
  await expect(icon).toHaveClass(/clear-night/)
  await expect(rain).toBeHidden()
  await expect(page.locator('home-sky')).not.toHaveAttribute('data-scrubbing')
  expect(requests).toBe(1)

  // Back to half past five by hand: it rains there too. Later today nobody knows.
  const sun = page.locator('day-arc input')
  await sun.fill('1050')
  await expect(words).toHaveText('21° and raining in Kerala')
  await expect(rain).toBeVisible()
  await sun.fill('1435')
  await expect(words).toHaveText('night in Kerala')
  await expect(rain).toBeHidden()

  // Once a visit, not each time someone comes back.
  await page.locator('.main-nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/now/)
  await page.goBack()
  await expect(words).toHaveText('25° and clear in Kerala')
  await expect(page.locator('home-sky')).not.toHaveAttribute('data-scrubbing')
})

test('the sky is back to now for whoever leaves while it arrives', async ({
  page,
}) => {
  await page.clock.setFixedTime(NIGHT)
  await page.goto('/')
  const sky = page.locator('home-sky')
  await expect(sky).toHaveAttribute('data-scrubbing')
  await page.locator('.main-nav a[href="/now/"]').first().click()
  await expect(page).toHaveURL(/now/)
  await expect(sky).not.toHaveAttribute('data-scrubbing')
  await expect(page.locator('html')).toHaveAttribute('data-night')
})

test('rain and stars move, but not for who prefers less motion', async ({
  page,
}) => {
  // As the forecast sometimes has it: drizzle, and hardly a cloud.
  await setWeather(page, { weather_code: 51, cloud_cover: 0 })
  const rain = page.locator('.sky-rain')
  const stars = page.locator('.sky-stars')
  /** Whether it looks different a few frames later. */
  const moves = (canvas: typeof rain) =>
    canvas.evaluate(async (canvas: HTMLCanvasElement) => {
      const before = canvas.toDataURL()
      await new Promise((resolve) => setTimeout(resolve, 200))
      return canvas.toDataURL() !== before
    })
  const check = async (canvas: typeof rain) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => moves(canvas)).toBe(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(() => moves(canvas)).toBe(false)
    await expect(canvas).toBeVisible()
  }
  await page.goto('/blog/')
  await check(rain)
  // At an hour still to come, nobody knows the weather.
  await page.evaluate((detail) => {
    document.dispatchEvent(new CustomEvent('sky:scrub', { detail }))
  }, NIGHT)
  await expect(rain).toBeHidden()
  await check(stars)
})

test('the light beside the text leaves the page behind it alone, and darkens nothing', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-01-10T18:15:00+05:30'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/now/')
  await expect(page.locator('.sky-dark')).toHaveCSS('opacity', '1')
  // Only the light, without the sky in front: browsers round its fades differently
  // from one picture to the next, by as much as the mistake looked for.
  await page.addStyleTag({
    content: 'body > :not(.sky-spill) { visibility: hidden !important }',
  })
  const spill = page.locator('.sky-spill')
  const text = (await page.locator('main .prose').first().boundingBox())!
  const lit = await readPixels(page)
  await spill.evaluate((el) => (el.style.display = 'none'))
  const bare = await readPixels(page)
  const changes = { brighter: 0, darker: 0, behindText: 0 }
  lit.data.forEach((value, i) => {
    const change = value - bare.data[i]!
    if (!change) return
    changes[change > 0 ? 'brighter' : 'darker']++
    const x = Math.floor(i / 3) % lit.width
    if (x >= text.x && x < text.x + text.width) changes.behindText++
  })
  expect(changes).toEqual({
    brighter: expect.any(Number),
    darker: 0,
    behindText: 0,
  })
  expect(changes.brighter).toBeGreaterThan(100_000)
})

async function readPixels(page: Page) {
  const { data, info } = await sharp(await page.screenshot({ fullPage: true }))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width }
}
