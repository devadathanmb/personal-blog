import { readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'
import type { CollectionEntry } from 'astro:content'

import { CLOUD_HEIGHT, CLOUD_WIDTH, paintClouds } from '~/utils/clouds'
import { formatDate, getRelativeTime, getYear } from '~/utils/datetime'
import { fetchRecentTrack, getShownTitle } from '~/utils/listenbrainz'
import { getOgImageName } from '~/utils/og'
import { getAdjacentPosts, getSeriesNavigation } from '~/utils/post-nav'
import { getNewYear } from '~/utils/shooting-stars'
import {
  getClearing,
  getCloudLight,
  getCover,
  getHeight,
  getMoonPhase,
  getSkyVars,
  getSun,
} from '~/utils/sky'
import { createView, parseStars } from '~/utils/stars'
import { local } from '~/utils/storage'
import { buildTagRelations } from '~/utils/tags'
import { generateToc } from '~/utils/toc'
import { weatherAt } from '~/utils/weather'

type Post = CollectionEntry<'blog'>

const createPost = (
  id: string,
  day: number,
  data: Partial<Post['data']> = {}
) =>
  ({
    id,
    collection: 'blog',
    data: { pubDate: new Date(Date.UTC(2026, 0, day)), series: '', ...data },
  }) as Post

test('dates are the day it was for the author, wherever the build runs', () => {
  // Half past one at night in Kerala, still the year before in UTC.
  const newYear = new Date('2026-01-01T01:30:00+05:30')
  expect(formatDate(newYear)).toBe('Jan 1, 2026')
  expect(getYear(newYear)).toBe('2026')
})

test('a title loses what an upload adds to it, and nothing else', () => {
  const show = (title: string, artist = 'Somebody') =>
    getShownTitle({ title, artist, url: '', playedAt: null })
  for (const [title, shown, artist] of [
    ['Fireflies (OFFICIAL MUSIC VIDEO)', 'Fireflies'],
    ['Yellow [Official Video] [4K]', 'Yellow'],
    [
      'Love Me Now (Official Video) (feat. Zoe Wees)',
      'Love Me Now (feat. Zoe Wees)',
    ],
    ['Nilamalare Video Song | Diamond Necklace | Vidyasagar', 'Nilamalare'],
    ['ഞാൻ | Video Song HD | Anwar | Prithviraj', 'ഞാൻ'],
    ['Oru Kinnaraganam HD 1080p | Dileep , Gajala', 'Oru Kinnaraganam'],
    ['Rathinamo - Official Music Video | Vidhu |TamilIndie', 'Rathinamo'],
    ['Nostalgia (VISUALIZER) #stutterhouse #vibez', 'Nostalgia'],
    ['Talwiinder - Gallan 4 (Lyrical Video)', 'Gallan 4', 'Talwiinder'],
    // The film comes first: all of it stays, as it is not sure which is the song.
    [
      'Shikkari Shambhu | Thaaram Video Song | Santhosh Varma',
      'Shikkari Shambhu | Thaaram | Santhosh Varma',
    ],
  ] as const)
    expect(show(title, artist)).toBe(shown)
  for (const title of [
    'Minungum Minnaminunge (Duet Version)',
    'Angu Vaana Konilu (From "ARM")',
    'Teri Meri - Reprise',
    'Yellow (Live) [Remastered 2021]',
    'Yellow (Live | Acoustic)',
    // Songs that are called this.
    ...['Video', 'Video Song', 'Video Games', 'Audio', 'Love Song', '#1'],
    'Shikkari Shambhu | Thaaram Song Ft Sreejith Edavana | Santhosh Varma',
  ])
    expect(show(title)).toBe(title)
})

test('a clock that runs behind does not put things in the future', () => {
  expect(getRelativeTime(Date.now() / 1000 + 90)).toBe('0s ago')
})

test('preview cards of numbered series posts do not share a file', () => {
  expect(getOgImageName('/blog/')).toBe('blog')
  expect(getOgImageName('/blog/2024/cs50/')).toBe('cs50')
  expect(getOgImageName('/blog/2025/postgres/1/')).toBe('2025-postgres-1')
  expect(getOgImageName('/blog/2025/linux/1/')).toBe('2025-linux-1')
})

test('a series is ordered by `order`, then by date, within its directory', () => {
  const posts = [
    createPost('2025/intro-to-go/b', 2),
    createPost('2025/intro-to-go/a', 1),
    createPost('2025/intro-to-go/first', 9, { order: 1 }),
    createPost('2025/other/a', 1),
    createPost('2025/single', 1),
  ]
  const nav = getSeriesNavigation(posts[1]!, posts)
  expect(nav).toMatchObject({
    seriesName: 'Intro To Go',
    position: 2,
    total: 3,
    prevPost: { id: '2025/intro-to-go/first' },
    nextPost: { id: '2025/intro-to-go/b' },
  })
  expect(getSeriesNavigation(posts[4]!, posts)).toBeNull()
})

test('neighbouring posts skip the ones that live elsewhere', () => {
  const posts = [
    createPost('old', 1),
    createPost('elsewhere', 2, { redirect: 'https://example.com' }),
    createPost('new', 3),
  ]
  expect(getAdjacentPosts(posts[0]!, posts)).toMatchObject({
    newerPost: { id: 'new' },
    olderPost: null,
  })
})

test('tags know which others they appear with', () => {
  expect(
    buildTagRelations([
      ['linux', 'life', ' linux '],
      ['life', 'cs'],
      ['', 'go'],
    ])
  ).toEqual({
    unique: ['cs', 'go', 'life', 'linux'],
    relations: {
      cs: ['life'],
      go: [],
      life: ['linux', 'cs'],
      linux: ['life'],
    },
  })
})

test('contents nest by level and leave out levels that are not listed', () => {
  const heading = (depth: number, text: string) => ({ depth, text, slug: text })
  const toc = generateToc([
    heading(1, 'title'),
    heading(2, 'a'),
    heading(3, 'b'),
    heading(6, 'fine print'),
    heading(2, 'c'),
  ])
  expect(toc).toMatchObject([
    { text: 'a', children: [{ text: 'b' }] },
    { text: 'c', children: [] },
  ])
})

test('the sun and moon are where they should be', () => {
  const kerala = [10.306808, 76.334108] as const
  const noon = getSun(new Date('2026-03-20T12:30:00+05:30'), ...kerala)
  expect(noon.altitude).toBeGreaterThan(75)
  expect(Math.abs(noon.arc)).toBeLessThan(0.1)
  expect(
    getSun(new Date('2026-03-20T00:30:00+05:30'), ...kerala).altitude
  ).toBeLessThan(-60)
  // The light leans left at sunrise and right at sunset, and never jumps from
  // one side to the other, not even at midnight.
  const leanAt = (time: string) =>
    getSun(new Date(`2026-03-20T${time}:00+05:30`), ...kerala).lean
  expect(leanAt('06:30')).toBeLessThan(-0.95)
  expect(leanAt('12:30')).toBeCloseTo(0, 1)
  expect(leanAt('18:30')).toBeGreaterThan(0.95)
  expect(Math.abs(leanAt('00:30'))).toBeLessThan(0.1)
  // A full moon, 3 January 2026.
  expect(getMoonPhase(new Date('2026-01-03T10:03:00Z'))).toBeCloseTo(0.5, 1)
})

test('the stars are where they should be', () => {
  const kerala = [10.306808, 76.334108] as const
  const stars = parseStars(
    JSON.parse(readFileSync('src/data/stars.json', 'utf8')) as number[]
  )
  const view = createView(new Date('2027-01-01T00:28:00+05:30'), ...kerala, 100)
  // The brightest comes first: Sirius, due south at half past midnight at New Year,
  // 63 degrees up, and white with a touch of blue.
  const sirius = stars[0]!
  const spot = view(sirius.at)!
  expect(sirius.magnitude).toBeLessThan(-1)
  expect(Math.abs(spot.x)).toBeLessThan(1)
  expect(Math.asin(spot.up) * (180 / Math.PI)).toBeCloseTo(63, 0)
  expect(sirius.tint).toBeLessThan(2)
  // Betelgeuse, further west by then, is one of the orange ones.
  const betelgeuse = stars.find(({ at, magnitude }) => {
    const declination = Math.asin(at[2]) * (180 / Math.PI)
    const ascension = Math.atan2(at[1], at[0]) * (180 / Math.PI)
    return (
      magnitude < 1 &&
      Math.abs(declination - 7.4) < 0.2 &&
      Math.abs(ascension - 88.8) < 0.2
    )
  })!
  expect(betelgeuse.tint).toBeGreaterThan(2)
  expect(view(betelgeuse.at)!.x).toBeGreaterThan(spot.x)
  // The pole star is behind anyone looking south, and half the sky is down.
  const up = stars.filter(({ at }) => view(at))
  expect(up.length).toBeGreaterThan(stars.length * 0.3)
  expect(up.length).toBeLessThan(stars.length * 0.6)
})

test('a song links to its video, or else to a search for it', async () => {
  const realFetch = globalThis.fetch
  const search = 'https://music.youtube.com/search?q=Punchiri+Thanjum+Bijibal'
  const linkFrom = async (origin_url?: string) => {
    globalThis.fetch = () =>
      Promise.resolve(
        Response.json({
          payload: {
            listens: [
              {
                track_metadata: {
                  track_name: 'Punchiri Thanjum',
                  artist_name: 'Bijibal',
                  additional_info: { origin_url },
                },
              },
            ],
          },
        })
      )
    return (await fetchRecentTrack('someone'))?.url
  }
  try {
    // Only the video, not the mix it was played in.
    expect(
      await linkFrom('https://music.youtube.com/watch?v=abc123&list=RDmine')
    ).toBe('https://music.youtube.com/watch?v=abc123')
    expect(await linkFrom('https://youtu.be/abc123?si=me')).toBe(
      'https://youtu.be/abc123'
    )
    // The page a song was started from, which isn't the song.
    for (const page of [
      'https://music.youtube.com/search?q=something+else',
      'https://music.youtube.com/playlist?list=PLmine',
      'https://music.youtube.com/',
      'https://youtu.be/',
      'https://jellyfin.example.com/watch?v=abc123',
      undefined,
    ])
      expect(await linkFrom(page), page).toBe(search)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('a year begins at midnight over home', () => {
  expect(getNewYear(new Date('2026-12-31T23:59:00+05:30'))).toBe(0)
  expect(getNewYear(new Date('2027-01-01T00:00:00+05:30'))).toBe(1)
  expect(getNewYear(new Date('2027-01-01T00:35:00+05:30'))).toBeCloseTo(0.5)
  expect(getNewYear(new Date('2027-01-01T01:00:00+05:30'))).toBe(0)
  // Midnight in London is an ordinary morning in Kerala.
  expect(getNewYear(new Date('2027-01-01T00:00:00Z'))).toBe(0)
})

test('rain never falls out of a clear sky', () => {
  expect(getCover({ code: 51, cloudCover: 0 })).toBeGreaterThan(0.7)
  expect(getCover({ code: 82, cloudCover: 10 })).toBe(1)
  // Dry weather is taken at its word.
  expect(getCover({ code: 0, cloudCover: 0 })).toBe(0)
  expect(getCover({ code: 2, cloudCover: 45 })).toBe(0.45)
  // Except that what is called partly cloudy has clouds in it.
  expect(getCover({ code: 1, cloudCover: 5 })).toBeGreaterThan(0.25)
})

/** How solid the clouds are, from 0 to 255, pixel by pixel. */
function getSolidity(cover: number) {
  let pixels = new Uint8ClampedArray()
  const canvas = {
    getContext: () => ({
      createImageData: (width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData: (image: ImageData) => (pixels = image.data),
    }),
  } as unknown as HTMLCanvasElement
  paintClouds(canvas, cover, {
    lit: [255, 255, 255],
    shade: [0, 0, 0],
    alpha: 1,
  })
  return pixels.filter((_, i) => i % 4 === 3)
}

test('a phone, which sees half the clouds, always has some when there are few', () => {
  const solidity = getSolidity(getCover({ code: 1, cloudCover: 5 }))
  /** Percent of each column that is solid cloud. */
  const columns = Array.from({ length: CLOUD_WIDTH }, (_, x) => {
    let solid = 0
    for (let y = 0; y < CLOUD_HEIGHT; y++)
      if (solidity[y * CLOUD_WIDTH + x]! > 127) solid++
    return (solid / CLOUD_HEIGHT) * 100
  })
  const seen = Math.round(CLOUD_WIDTH * 0.45)
  const views = columns.map((_, from) => {
    let sum = 0
    for (let i = 0; i < seen; i++) sum += columns[(from + i) % CLOUD_WIDTH]!
    return sum / seen
  })
  expect(Math.min(...views)).toBeGreaterThan(1)
})

test('clouds gather and clear without a jump, and close an overcast sky', () => {
  const means = Array.from({ length: 101 }, (_, percent) => {
    const solidity = getSolidity(percent / 100)
    return solidity.reduce((sum, value) => sum + value, 0) / solidity.length
  })
  const steps = means.slice(1).map((mean, i) => mean - means[i]!)
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
  // The steepest one is the last, when the sky closes.
  expect(Math.max(...steps)).toBeLessThan(5)
  expect(getSolidity(1.3)).toEqual(getSolidity(1))
})

test('by day, clouds are greyer than the sky, or an overcast one looks blue', () => {
  const noon = { altitude: 60, arc: 0, lean: 0 }
  const blueness = ([r, , b]: number[]) => b! - r!
  for (const theme of ['light', 'dark'] as const) {
    const sky = getSkyVars(noon, theme, { cloud: 0, rain: 0 })
    const top = sky[`--sky-top-${theme}`]!.match(/\d+/g)!.map(Number)
    const { shade } = getCloudLight(noon, theme)
    expect(blueness(shade)).toBeLessThan(blueness(top) * 0.33)
  }
})

test('the accent is readable on the darkest cloud of a white page', () => {
  type Color = number[]
  const over = (color: Color, below: Color, alpha: number) =>
    below.map((channel, i) => channel + (color[i]! - channel) * alpha)
  const luminance = (color: Color) => {
    const [r, g, b] = color.map((channel) =>
      channel <= 10 ? channel / 3294 : ((channel / 255 + 0.055) / 1.055) ** 2.4
    )
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  for (const altitude of [-40, -16, -9, -5, -2, 1, 3, 8, 17, 30, 60]) {
    const sun = { altitude, arc: 1, lean: 1 }
    const vars = getSkyVars(sun, 'light', { cloud: 1, rain: 0 })
    const read = (name: string) =>
      vars[`--sky-${name}-light`]!.match(/[\d.]+/g)!.map(Number)
    const { shade, alpha } = getCloudLight(sun, 'light')
    const [r, g, b, tint] = read('top')
    const sky = over([r!, g!, b!], [255, 255, 255], tint!)
    const cloud = over(shade, sky, alpha)
    const contrast =
      (luminance(cloud) + 0.05) / (luminance(read('accent').slice(0, 3)) + 0.05)
    expect(contrast, `sun at ${altitude}°`).toBeGreaterThan(4)
  }
})

test('storage that is blocked reads as empty', () => {
  // Node has no localStorage here, which fails the way a blocked one does.
  expect(local.get('theme')).toBeNull()
  expect(() => local.set('theme', 'dark')).not.toThrow()
  expect(() => local.remove('theme')).not.toThrow()
})

test('the weather of the last day is known, and no other', () => {
  const noon = Date.UTC(2026, 0, 10, 12)
  const hour = 60 * 60_000
  const weather = {
    ...{ temp: 27, code: 0, isDay: true, cloudCover: 0 },
    hours: [
      { at: noon - 2 * hour, temp: 20, code: 63, cloudCover: 100 },
      { at: noon - hour, temp: 24, code: 3, cloudCover: 60 },
      { at: noon, temp: 27, code: 0, cloudCover: 0 },
    ],
  }
  const at = (hours: number) =>
    weatherAt(weather, new Date(noon + hours * hour))
  expect(at(-2)).toMatchObject({ code: 63, cloudCover: 100 })
  expect(at(-1.75)).toEqual({ temp: 21, code: 63, cloudCover: 90 })
  expect(at(-0.25)).toMatchObject({ code: 0, cloudCover: 15 })
  // A few minutes later it is still the newest there is.
  expect(at(0.1)).toMatchObject({ code: 0, cloudCover: 0 })
  expect(at(-3)).toBeNull()
  expect(at(1)).toBeNull()
  expect(weatherAt({ ...weather, hours: undefined }, new Date(noon))).toBeNull()
})

test('the accent can be read on the sky, however high the sun', () => {
  const read = (color: string) => color.match(/[\d.]+/g)!.map(Number)
  const luminance = (rgb: number[]) => {
    const [r = 0, g = 0, b = 0] = rgb.map((value) => {
      const share = value / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const [theme, page] of [
    ['light', 255],
    ['dark', 5],
  ] as const)
    for (let altitude = -20; altitude <= 80; altitude++) {
      const vars = getSkyVars({ altitude, arc: 0.5, lean: 0.5 }, theme, {
        cloud: 0,
        rain: 0,
      })
      const [r = 0, g = 0, b = 0, alpha = 0] = read(vars[`--sky-top-${theme}`]!)
      const sky = [r, g, b].map((value) => page + (value - page) * alpha)
      const accent = read(vars[`--sky-accent-${theme}`]!).slice(0, 3)
      const [dim = 0, bright = 0] = [luminance(sky), luminance(accent)].sort(
        (a, b) => a - b
      )
      expect(
        (bright + 0.05) / (dim + 0.05),
        `${theme} with the sun at ${altitude}°`
      ).toBeGreaterThan(4.5)
    }
})

test('the light is another one through the day, not only at its ends', () => {
  const lookAt = (time: string) => {
    const sun = getSun(new Date(`2026-01-10T${time}:00+05:30`), 10.3, 76.3)
    const weather = { cloud: 0, rain: 0 }
    const vars = getSkyVars(sun, 'light', weather)
    const [red = 0, , blue = 0] =
      vars['--sky-glow-light']!.match(/[\d.]+/g)!.map(Number)
    return { ...sun, warmth: red - blue, high: getHeight(sun) }
  }
  const [morning, noon, afternoon] = ['09:00', '12:25', '16:30'].map(lookAt)
  expect(noon!.high).toBeGreaterThan(0.9)
  expect(morning!.high).toBeLessThan(0.5)
  expect(afternoon!.high).toBeLessThan(0.5)
  // Heavy clouds hide where the sun is.
  expect(getClearing(afternoon!, 'light', 0)).toBeGreaterThan(0.5)
  expect(getClearing(afternoon!, 'light', 1)).toBeLessThan(0.1)
  // Nearly white at noon, and golden in the haze of the afternoon.
  expect(noon!.warmth).toBeLessThan(30)
  expect(morning!.warmth).toBeGreaterThan(noon!.warmth + 30)
  expect(afternoon!.warmth).toBeGreaterThan(morning!.warmth + 20)
})
