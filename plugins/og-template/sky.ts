// The sky over home on a still picture, in the colors and with the stars of the live
// one (src/components/backgrounds/Sky.astro). Stronger than there: cards are seen
// small, and nobody reads paragraphs on them.
import { readFileSync } from 'node:fs'

import { FEATURES } from '../../src/config'
import {
  getClearing,
  getDarkness,
  getHeight,
  getSkyVars,
  getSun,
} from '../../src/utils/sky'
import { STAR_COLORS, createView, parseStars } from '../../src/utils/stars'

export const WIDTH = 1200
export const HEIGHT = 630

/** Near-black, like the page. */
const PAGE = 5
const STRENGTH = 1.7
/** Where the sky has faded out, as a share of the height: just past the foot. */
const DEPTH = 1.1

type Stops = readonly (readonly [at: number, value: number])[]

/** The fades of Sky.astro. */
const FADE: Stops = [
  [0, 1],
  [0.1, 0.94],
  [0.2, 0.8],
  [0.3, 0.62],
  [0.4, 0.44],
  [0.5, 0.29],
  [0.6, 0.17],
  [0.7, 0.09],
  [0.8, 0.04],
  [0.9, 0.01],
  [1, 0],
]
const GLOW: Stops = [
  [0, 1],
  [0.25, 0.8],
  [0.5, 0.42],
  [0.75, 0.12],
  [1, 0],
]
/** And of the stars in night-sky.ts. */
const STAR_GLOW: Stops = [
  [0, 1],
  [0.07, 1],
  [0.13, 0.4],
  [0.3, 0.13],
  [0.58, 0.035],
  [1, 0],
]
/** Ordered dithering, four pixels by four. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/** Stars brighter than this have a glow. */
const GLOW_MAGNITUDE = 3.4

const clamp = (value: number) => Math.max(0, Math.min(1, value))

const smoothstep = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** The value at a place between two stops. */
function readStops(stops: Stops, at: number): number {
  let [from, value] = stops[0]!
  for (const [to, next] of stops) {
    if (at <= to)
      return to === from
        ? next
        : value + ((next - value) * (at - from)) / (to - from)
    from = to
    value = next
  }
  return value
}

function parseColor(css: string) {
  const [r = 0, g = 0, b = 0, alpha = 1] = (css.match(/[\d.]+/g) ?? []).map(
    Number
  )
  return { rgb: [r, g, b] as const, alpha: Math.min(1, alpha * STRENGTH) }
}

/** Lay a color over one pixel. */
function blend(
  pixels: Float32Array,
  x: number,
  y: number,
  color: readonly number[],
  alpha: number
) {
  const start = (y * WIDTH + x) * 3
  for (const [channel, value] of color.entries()) {
    const under = pixels[start + channel]!
    pixels[start + channel] = under + (value - under) * alpha
  }
}

function paintLight(pixels: Float32Array, at: Date) {
  const { lat, lon } = FEATURES.location
  const sun = getSun(at, lat, lon)
  const vars = getSkyVars(sun, 'dark', { cloud: 0, rain: 0 })
  const top = parseColor(vars['--sky-top-dark']!)
  const glow = parseColor(vars['--sky-glow-dark']!)
  const clearing = getClearing(sun, 'dark', 0)
  const sunX = WIDTH * (0.5 + sun.lean * 0.42)
  const sunY = 48 - getHeight(sun) * 96

  for (let y = 0; y < HEIGHT; y++) {
    const fade = readStops(FADE, y / (HEIGHT * DEPTH))
    for (let x = 0; x < WIDTH; x++) {
      const near = Math.hypot((x - sunX) / (WIDTH * 1.05), (y - sunY) / 600)
      const lit = Math.hypot((x - sunX) / (WIDTH * 0.98), (y - sunY) / 560)
      const thinned = 1 - clearing * readStops(GLOW, near)
      blend(pixels, x, y, top.rgb, top.alpha * thinned * fade)
      blend(pixels, x, y, glow.rgb, glow.alpha * readStops(GLOW, lit) * fade)
    }
  }
}

function paintStars(pixels: Float32Array, at: Date) {
  const { lat, lon } = FEATURES.location
  const darkness = getDarkness(getSun(at, lat, lon))
  if (!darkness) return
  const view = createView(at, lat, lon, WIDTH * 0.38)
  const stars = parseStars(
    JSON.parse(readFileSync('src/data/stars.json', 'utf8')) as number[]
  )

  for (const { at: place, magnitude, tint } of stars) {
    const out = smoothstep(0, 1.3, darkness ** 0.6 * 8.6 - 2 - magnitude)
    const spot = view(place)
    if (!out || !spot) continue
    const centerX = WIDTH / 2 + spot.x
    const centerY = HEIGHT * 0.36 + spot.y
    const radius = 0.8 + 2.28 * 10 ** (-0.17 * (magnitude + 0.5))
    const glows = magnitude < GLOW_MAGNITUDE
    const reach = radius * (glows ? 8 : 1.6)
    // Gone before the small print.
    const strength =
      clamp(Math.max(0.2, 1.25 - magnitude * 0.18)) *
      out *
      (1 - smoothstep(0.45, 0.95, centerY / HEIGHT))
    const [, ...color] = STAR_COLORS[tint]!

    const right = Math.min(WIDTH, centerX + reach)
    const bottom = Math.min(HEIGHT, centerY + reach)
    for (let y = Math.max(0, Math.floor(centerY - reach)); y < bottom; y++) {
      for (let x = Math.max(0, Math.floor(centerX - reach)); x < right; x++) {
        const distance = Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY)
        const light = glows
          ? readStops(STAR_GLOW, distance / reach)
          : clamp(radius - distance + 0.5)
        blend(pixels, x, y, color, light * strength)
      }
    }
  }
}

/** The sky at a moment, as raw RGB pixels. */
export function paintSky(at: Date): Buffer {
  const pixels = new Float32Array(WIDTH * HEIGHT * 3).fill(PAGE)
  paintLight(pixels, at)
  paintStars(pixels, at)

  // Rounding up or down in a fixed pattern hides the stripes of slow dark fades. It
  // packs far better than random grain.
  return Buffer.from(
    pixels.map((value, i) => {
      const pixel = Math.floor(i / 3)
      const row = Math.floor(pixel / WIDTH) % 4
      return Math.floor(value + (DITHER[row * 4 + (pixel % 4)]! + 0.5) / 16)
    })
  )
}
