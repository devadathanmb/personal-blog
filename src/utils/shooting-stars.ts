// Shooting stars: one every minute or so, and a few more in the first hour of a new
// year over home.
import { SITE } from '~/config'

const homeClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: SITE.timezone,
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
})

/** 1 for the first ten minutes of a year over home, and 0 again an hour in. */
export function getNewYear(date: Date): number {
  const parts = Object.fromEntries(
    homeClock.formatToParts(date).map(({ type, value }) => [type, +value])
  )
  if (parts.month !== 1 || parts.day !== 1 || parts.hour !== 0) return 0
  return Math.min(1, (60 - parts.minute!) / 50)
}

interface ShootingStar {
  start: number
  /** Milliseconds it burns for; its trail glows on a little longer. */
  life: number
  x: number
  y: number
  /** The whole way it goes, in CSS pixels. */
  across: number
  down: number
  /** 0 to 1: most are small and faint. */
  size: number
}

export interface Scene {
  width: number
  height: number
  /** How dark the sky is, 0 to 1. */
  darkness: number
  /** How many times as many as usual. */
  times: number
  /** On the light page only white shows. */
  light: boolean
  /** A soft round white light, to draw at any size. */
  glow: CanvasImageSource
}

/** Milliseconds until the first, soon after the stars are out, and between later
    ones, on an ordinary night. */
const FIRST = [1_200, 2_600] as const
const NEXT = [25_000, 70_000] as const
/** The trail is drawn in this many pieces, each as old as it is. */
const PIECES = 44
/** Milliseconds in which what it leaves behind fades to a third. */
const LINGERING = 420

/** Its colors along the way, as in photographs, only paler: a little green as the
    air begins to glow, then blue-white, and a little rose as it burns out. */
const PATH_COLORS = [
  [0, 150, 226, 206],
  [0.38, 178, 212, 255],
  [0.68, 230, 230, 255],
  [1, 250, 190, 182],
] as const

const between = ([least, most]: readonly [number, number]) =>
  least + Math.random() * (most - least)

function colorAt(share: number, whiteness: number): string {
  const next = Math.max(
    1,
    PATH_COLORS.findIndex(([at]) => share <= at)
  )
  const [fromAt, ...from] = PATH_COLORS[next - 1]!
  const [toAt, ...to] = PATH_COLORS[next]!
  const t = (share - fromAt) / (toAt - fromAt)
  const [r, g, b] = from.map((channel, i) => {
    const color = channel + (to[i]! - channel) * t
    return Math.round(color + (255 - color) * whiteness)
  })
  return `rgb(${r} ${g} ${b})`
}

/** It slows down as it burns: how far along it is after a share of its life, and
    the other way round. */
const SLOWING = 1.7
const travelled = (time: number) => 1 - (1 - Math.min(1, time)) ** SLOWING
const reachedAt = (share: number) => 1 - (1 - share) ** (1 / SLOWING)

/** How brightly it burns along the way: it swells, and is brightest late. */
const burnAt = (share: number) =>
  Math.sin(Math.PI * Math.min(1, share) ** 1.35) ** 0.8

export class ShootingStars {
  private flying: ShootingStar | null = null
  /** What is left to wait, in milliseconds of an ordinary night. */
  private wait = between(FIRST)
  private last = 0

  get areFlying() {
    return this.flying !== null
  }

  /** Nothing falls while the hours fly by under someone's hand. */
  clear() {
    this.flying = null
  }

  /** Never two at once: the next one waits until the last has faded. */
  draw(context: CanvasRenderingContext2D, now: number, scene: Scene) {
    // No more than a second at once: a page left in the background owes nothing.
    const elapsed = Math.min(1000, now - this.last)
    this.last = now
    if (!this.flying) {
      this.wait -= elapsed * scene.times
      if (scene.darkness < 0.5) this.wait = Math.max(this.wait, FIRST[0])
      if (this.wait > 0) return
      this.wait = between(NEXT)
      this.flying = this.create(now, scene)
    }
    if (!this.drawOne(context, now, this.flying, scene)) this.flying = null
  }

  private create(now: number, { width, height }: Scene): ShootingStar {
    const size = Math.random() ** 1.6
    const x = between([0.08, 0.92]) * width
    const reach = Math.min(width * 0.5, 170 + size * 270)
    return {
      start: now,
      life: 1300 + size * 900,
      x,
      y: between([0.02, 0.2]) * height,
      // Towards the wider side, so it doesn't leave the picture.
      across: x > width / 2 ? -reach : reach,
      down: reach * between([0.22, 0.55]),
      size,
    }
  }

  /** Whether there was still something to see of it. */
  private drawOne(
    context: CanvasRenderingContext2D,
    now: number,
    { start, life, x, y, across, down, size }: ShootingStar,
    { darkness, light: onLight, glow }: Scene
  ): boolean {
    const gone = now - start
    if (gone > life + LINGERING * 4) return false

    const head = travelled(gone / life)
    const strength = (0.45 + size * 0.4) * darkness
    const thickness = 0.7 + size * 0.8

    context.lineCap = 'butt'
    for (let piece = 1; piece <= PIECES; piece++) {
      const from = ((piece - 1) / PIECES) * head
      const to = (piece / PIECES) * head
      const age = Math.max(0, gone - reachedAt(to) * life)
      const hot = Math.exp(-age / (130 + size * 90))
      const left = Math.exp(-age / LINGERING)
      const alpha = burnAt(to) * strength * (hot * 0.8 + left * 0.2)
      if (alpha < 0.004) continue
      context.strokeStyle = onLight ? '#fff' : colorAt(to, hot * 0.6)
      context.beginPath()
      context.moveTo(x + across * from, y + down * from)
      context.lineTo(x + across * to, y + down * to)
      // A fine line, widest at the head, in a faint light.
      context.globalAlpha = alpha * 0.1
      context.lineWidth = thickness * 3 * (1 - 0.8 * Math.exp(-age / 90))
      context.stroke()
      context.globalAlpha = alpha
      context.lineWidth = thickness * (0.45 + hot * 1.1)
      context.stroke()
    }

    if (gone < life) {
      const reach = thickness * 8
      context.globalAlpha = burnAt(head) * strength
      context.drawImage(
        glow,
        x + across * head - reach,
        y + down * head - reach,
        reach * 2,
        reach * 2
      )
    }
    return true
  }
}
