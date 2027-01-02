import { test as base } from '@playwright/test'

import type { Page } from '@playwright/test'

export { expect } from '@playwright/test'
export type { Page } from '@playwright/test'

/** Only the built site answers: no weather, no song and nothing from a local Worker,
    unless a test makes them up. */
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    await page.route('**/*', (route) => {
      const url = route.request().url()
      return url.startsWith(`${baseURL}/`) && !url.startsWith(`${baseURL}/api/`)
        ? route.continue()
        : route.abort()
    })
    await use(page)
  },
})

export interface Song {
  title: string
  artist: string
  playing?: boolean
}

/** What ListenBrainz says from now on. Asked anew each time, so a test can change it. */
export const playSongs = (page: Page, getSong: () => Song | null) =>
  page.route('https://api.listenbrainz.org/**', (route) => {
    const song = getSong()
    if (!song) return route.abort()
    const isPlayingNow = route.request().url().endsWith('/playing-now')
    const listen = {
      listened_at: 1,
      track_metadata: { track_name: song.title, artist_name: song.artist },
    }
    const listens = isPlayingNow && song.playing === false ? [] : [listen]
    return route.fulfill({ json: { payload: { listens } } })
  })

/** Has the page ask for the song again until `check` passes. In steps shorter than the
    10 seconds after which it gives a request up. */
export const untilRefreshed = (page: Page, check: () => Promise<void>) =>
  base
    .expect(async () => {
      await page.clock.fastForward(8000)
      await check()
    })
    .toPass({ intervals: [20], timeout: 10_000 })

/** What Open-Meteo says. */
export const setWeather = (
  page: Page,
  current: { weather_code: number; cloud_cover: number }
) =>
  page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: { current: { temperature_2m: 27, is_day: 1, ...current } },
    })
  )
