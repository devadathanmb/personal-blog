// Paints the night: the stars, and a shooting star now and then.
// Everything here is slow. Stars come out brightest first, drift with the real sky
// and shimmer unevenly, more so near the horizon, where there is more air to look
// through.
import { ShootingStars, getNewYear } from '~/utils/shooting-stars'
import { STAR_COLORS, createView, loadStars } from '~/utils/stars'

import type { Spot, Star } from '~/utils/stars'

export interface Moment {
  date: Date
  lat: number
  lon: number
  /** How dark the sky is, 0 to 1: how many stars are out. */
  darkness: number
  /** Whether time goes on, or stands still at `date`. */
  live: boolean
  /** Whether to keep up with a hand dragging the sun. */
  swift: boolean
  /** On the light page only white shows. */
  light: boolean
  /** Nothing moves for visitors who prefer reduced motion. */
  still: boolean
}

/** Stars this bright shimmer; the rest are painted once and only drift. */
const SHIMMER_MAGNITUDE = 3.4
/** Now and then one of the very brightest glints. */
const GLINT_MAGNITUDE = 1.7
/** The sky turns by a tenth of a pixel in this time. */
const DRIFT_MS = 1500
/** Shimmering is too slow to need every frame. */
const FRAME_MS = 60
/** Most pixels to draw at once. Zoomed in, the sky gets sharper up to here. */
const MOST_PIXELS = 16_000_000
/** How many times as many shooting stars fall as a new year begins. */
const NEW_YEAR_TIMES = 4

const GLOW_SIZE = 256
const WHITE = [0, 255, 255, 255] as const
/** How far a star's glow reaches, in times its own radius. */
const GLOW_REACH = 8

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** A star's size on screen, in CSS pixels. */
const radiusOf = (magnitude: number) =>
  0.42 + 1.2 * 10 ** (-0.17 * (magnitude + 0.5))

const strengthOf = (magnitude: number) =>
  Math.max(0.2, Math.min(1, 1.25 - magnitude * 0.18))

/** Slow and never quite the same twice: three waves that don't fit together. */
function shimmer(phase: number, seconds: number) {
  const turn = phase * 40
  return (
    0.5 +
    0.25 * Math.sin(seconds * (0.5 + phase * 0.35) + turn) +
    0.15 * Math.sin(seconds * 1.13 + turn * 1.7) +
    0.1 * Math.sin(seconds * 1.87 + turn * 2.3)
  )
}

/** Close to 0 nearly always, swelling to 1 for a few seconds each minute or so. */
const glint = (phase: number, seconds: number) =>
  Math.max(0, Math.sin(seconds * (0.07 + phase * 0.05) + phase * 90)) ** 80

/** A soft round light, from the middle of its canvas to the edge. */
function paintRound(stops: readonly (readonly [at: number, color: string])[]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GLOW_SIZE
  const context = canvas.getContext('2d')
  if (!context) return canvas
  const middle = GLOW_SIZE / 2
  const light = context.createRadialGradient(
    middle,
    middle,
    0,
    middle,
    middle,
    middle
  )
  for (const [at, color] of stops) light.addColorStop(at, color)
  context.fillStyle = light
  context.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE)
  return canvas
}

/** A point of light and the soft glow around it, drawn once for each color. */
const paintGlow = ([, r, g, b]: readonly [number, number, number, number]) =>
  paintRound([
    [0, '#fff'],
    [0.07, `rgb(${r} ${g} ${b})`],
    [0.13, `rgb(${r} ${g} ${b} / 0.4)`],
    [0.3, `rgb(${r} ${g} ${b} / 0.13)`],
    [0.58, `rgb(${r} ${g} ${b} / 0.035)`],
    [1, `rgb(${r} ${g} ${b} / 0)`],
  ])

/** Two fine crossed rays, for a glint. */
function paintRays() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GLOW_SIZE
  const context = canvas.getContext('2d')
  if (!context) return canvas
  const middle = GLOW_SIZE / 2
  context.translate(middle, middle)
  for (const [wide, tall] of [
    [1, 0.022],
    [0.022, 1],
  ] as const) {
    context.save()
    context.scale(wide, tall)
    const ray = context.createRadialGradient(0, 0, 0, 0, 0, middle)
    ray.addColorStop(0, '#fff')
    ray.addColorStop(0.3, 'rgb(255 255 255 / 0.4)')
    ray.addColorStop(1, 'rgb(255 255 255 / 0)')
    context.fillStyle = ray
    context.beginPath()
    context.arc(0, 0, middle, 0, Math.PI * 2)
    context.fill()
    context.restore()
  }
  return canvas
}

export class NightSky {
  /** How dark it looks, easing towards how dark it is. */
  private darkness = 0
  private moment: Moment | null = null
  private since = 0
  private width = 0
  private height = 0

  private stars: Star[] = []
  private glows: HTMLCanvasElement[] = []
  private whiteGlow: HTMLCanvasElement | null = null
  private rays: HTMLCanvasElement | null = null
  /** How far the visitor has zoomed in with their fingers. */
  zoom = 1

  /** Everything that only drifts, painted now and then. */
  private backdrop = document.createElement('canvas')
  private lastDrift = -Infinity
  private lastFrame = -Infinity
  private shimmering: (Spot & { star: Star })[] = []

  private shootingStars = new ShootingStars()
  /** How many times as many of them as on an ordinary night. */
  private times = 1

  constructor(private canvas: HTMLCanvasElement) {}

  /** Whether there is, or is about to be, anything to see. */
  get isOut() {
    return this.darkness > 0 || (this.moment?.darkness ?? 0) > 0
  }

  async show(moment: Moment) {
    this.moment = moment
    this.since = performance.now()
    this.lastDrift = -Infinity
    if (moment.still) this.darkness = moment.darkness
    this.canvas.hidden = !this.isOut
    if (this.canvas.hidden) return
    if (!this.stars.length) {
      const stars = await loadStars().catch(() => [])
      if (!stars.length) return
      if (!this.stars.length) {
        this.stars = stars
        this.glows = STAR_COLORS.map(paintGlow)
        this.whiteGlow = paintGlow(WHITE)
        this.rays = paintRays()
      }
    }
    // Later moments may have come while the stars were loading.
    if (this.moment.still) this.paint(this.since)
  }

  draw(now: number) {
    if (!this.moment || !this.stars.length || this.moment.still) return
    const { swift } = this.moment
    const isQuick = swift || this.shootingStars.areFlying
    if (!isQuick && now - this.lastFrame < FRAME_MS) return
    if (now - this.lastFrame >= FRAME_MS) {
      this.lastFrame = now
      this.easeDarkness()
    }
    this.canvas.hidden = !this.isOut
    if (!this.canvas.hidden) this.paint(now)
  }

  private easeDarkness() {
    const { darkness, swift } = this.moment!
    const missing = darkness - this.darkness
    if (!missing) return
    this.darkness =
      Math.abs(missing) < 0.004
        ? darkness
        : this.darkness + missing * (swift ? 0.25 : 0.035)
    // Other stars are out now.
    this.lastDrift = -Infinity
  }

  private paint(now: number) {
    const context = this.fit()
    if (!context) return
    if (now - this.lastDrift >= DRIFT_MS) {
      this.lastDrift = now
      this.paintBackdrop(now)
    }
    context.clearRect(0, 0, this.width, this.height)
    context.globalAlpha = 1
    context.drawImage(this.backdrop, 0, 0, this.width, this.height)
    this.drawShimmering(context, now)
    const { still, swift, light } = this.moment!
    const { width, height, darkness, times } = this
    if (still || swift) {
      this.shootingStars.clear()
      return
    }
    this.shootingStars.draw(context, now, {
      width,
      height,
      darkness,
      times,
      light,
      glow: light ? this.whiteGlow! : this.glows[1]!,
    })
  }

  /** Match both canvases to the box, only when it has changed. */
  private fit() {
    const { clientWidth, clientHeight } = this.canvas
    const ratio = Math.min(
      (window.devicePixelRatio || 1) * this.zoom,
      Math.sqrt(MOST_PIXELS / (clientWidth * clientHeight || 1))
    )
    const width = Math.round(clientWidth * ratio)
    const height = Math.round(clientHeight * ratio)
    const context = this.canvas.getContext('2d')
    if (this.canvas.width !== width || this.canvas.height !== height) {
      for (const canvas of [this.canvas, this.backdrop]) {
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0)
      }
      this.width = clientWidth
      this.height = clientHeight
      this.lastDrift = -Infinity
    }
    return context
  }

  /** How far out a star is: the darker, the fainter the ones that show. */
  private outness(magnitude: number) {
    return smoothstep(0, 1.3, this.darkness ** 0.6 * 8.6 - 2 - magnitude)
  }

  private paintBackdrop(now: number) {
    const context = this.backdrop.getContext('2d')
    if (!context) return
    const { width, height } = this
    const { date, lat, lon, live, light: onLight } = this.moment!
    const gone = live ? now - this.since : 0
    const today = new Date(date.getTime() + gone)
    const scale = 220 + width * 0.2
    const view = createView(today, lat, lon, scale)
    const place = (at: Star['at'], margin: number): Spot | null => {
      const spot = view(at)
      if (!spot) return null
      const x = width / 2 + spot.x
      const y = height * 0.36 + spot.y
      return x < -margin ||
        x > width + margin ||
        y < -margin ||
        y > height + margin
        ? null
        : { x, y, up: spot.up }
    }
    context.clearRect(0, 0, width, height)

    this.shimmering = []
    for (const star of this.stars) {
      const { at, magnitude, tint } = star
      const out = this.outness(magnitude)
      // Brightest first, so the rest are not out either.
      if (!out) break
      const spot = place(at, 20)
      if (!spot) continue
      if (magnitude < SHIMMER_MAGNITUDE) {
        this.shimmering.push({ ...spot, star })
        continue
      }
      const [, r, g, b] = onLight ? WHITE : STAR_COLORS[tint]!
      context.globalAlpha = strengthOf(magnitude) * out
      context.fillStyle = `rgb(${r} ${g} ${b})`
      context.beginPath()
      context.arc(spot.x, spot.y, radiusOf(magnitude), 0, Math.PI * 2)
      context.fill()
    }

    this.times = 1 + (NEW_YEAR_TIMES - 1) * getNewYear(today)
  }

  private drawShimmering(context: CanvasRenderingContext2D, now: number) {
    const seconds = now / 1000
    const { still, light: onLight } = this.moment!
    for (const { x, y, up, star } of this.shimmering) {
      const { magnitude, tint, phase } = star
      const unsteady = 0.22 + 0.4 * (1 - up)
      const light = still ? 1 : 1 - unsteady * (1 - shimmer(phase, seconds))
      const flash =
        still || magnitude > GLINT_MAGNITUDE ? 0 : glint(phase, seconds)
      const out = this.outness(magnitude)
      const reach =
        radiusOf(magnitude) *
        GLOW_REACH *
        (0.88 + light * 0.12) *
        (1 + flash * 0.35)
      context.globalAlpha = Math.min(1, strengthOf(magnitude) * light * out)
      context.drawImage(
        onLight ? this.whiteGlow! : this.glows[tint]!,
        x - reach,
        y - reach,
        reach * 2,
        reach * 2
      )
      if (flash < 0.01) continue
      const ray = reach * (0.8 + flash * 0.5)
      context.globalAlpha = flash * 0.42 * out
      context.drawImage(this.rays!, x - ray, y - ray, ray * 2, ray * 2)
    }
  }
}
