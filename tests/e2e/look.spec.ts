import { expect, test } from '@playwright/test'

import { filmClip } from '../../scripts/look-capture'
import { applyVariant } from '../../scripts/look-variant'

test('CSS variants override inline styles without breaking quoted, nested or escaped commas', async ({
  page,
}) => {
  await page.addInitScript(
    applyVariant,
    String.raw`
    @media screen {
      [data-tags="go,rust"], .a\,b, :is(.c, :where(.d, .e)) {display: flex}
      [data-tags="go,rust"]::before {content: 'hello'}
    }
  `
  )
  await page.goto(
    `data:text/html,${encodeURIComponent(`
    <p data-tags="go,rust" style="display: none"></p>
    <p class="a,b"></p>
    <p class="e"></p>
  `)}`
  )
  for (const p of await page.locator('p').all())
    await expect(p).toHaveCSS('display', 'flex', { timeout: 500 })
  expect(
    await page
      .locator('p')
      .first()
      .evaluate((el) => getComputedStyle(el, '::before').content)
  ).toBe('"hello"')
})

test('a filmed detail stays in view when an image above it loads on scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.setContent(`
    <div style="height:5000px"></div>
    <img loading="lazy" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='950'/%3E">
    <footer>End</footer>
  `)
  const footer = page.locator('footer')
  const clip = await filmClip(footer, async () => {
    await page
      .locator('img')
      .evaluate((image: HTMLImageElement) => image.decode())
  })
  await expect(footer).toBeInViewport({ ratio: 1 })
  expect(clip.y + clip.height).toBeLessThanOrEqual(800)
  expect(clip.height).toBeGreaterThan(0)
})
