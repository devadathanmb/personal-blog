import type { Locator, Page } from '@playwright/test'

/** Space around a close-up: glows and notes reach past their box. */
export const MARGIN = 48

export const loadImages = (page: Page) =>
  page.evaluate(async () => {
    const images = [...document.querySelectorAll('img')]
    for (const image of images) image.loading = 'eager'
    await Promise.all(images.map((image) => image.decode().catch(() => null)))
    await document.fonts.ready
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    )
  })

export async function filmClip(part: Locator, settle: () => Promise<void>) {
  const page = part.page()
  // A lazy image can push a footer a whole viewport away after scrolling.
  await loadImages(page)
  const center = () =>
    part.evaluate(
      (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }),
      undefined,
      { timeout: 3000 }
    )
  await center()
  await settle()
  await center()
  return visibleClip(part)
}

export async function visibleClip(part: Locator) {
  const page = part.page()
  const box = await part.boundingBox({ timeout: 3000 })
  if (!box) throw new Error('The selected element disappeared')
  const x = Math.max(0, Math.floor(box.x - MARGIN))
  const y = Math.max(0, Math.floor(box.y - MARGIN))
  const { width, height } = page.viewportSize()!
  const clip = {
    x,
    y,
    width: Math.min(Math.ceil(box.x + box.width + MARGIN), width) - x,
    height: Math.min(Math.ceil(box.y + box.height + MARGIN), height) - y,
  }
  if (clip.width <= 0 || clip.height <= 0)
    throw new Error('The selected element is outside the viewport')
  return clip
}
