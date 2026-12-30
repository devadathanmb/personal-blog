// The stars over home, at their real places and in their real colors, and the Milky
// Way among them. The list (Hipparcos, to magnitude 5.3, about as faint as eyes
// can see, via github.com/ofrohn/d3-celestial) is flat groups of right ascension,
// declination, magnitude and color index, each times ten, brightest first.
import { getSiderealDegrees } from '~/utils/sky'

type Vector = readonly [x: number, y: number, z: number]

export interface Star {
  /** Where it is on the turning sky, whatever the hour. */
  at: Vector
  magnitude: number
  /** Place in `STAR_COLORS`. */
  tint: number
  /** 0 to 1, and its own: keeps stars from twinkling together. */
  phase: number
}

export interface Spot {
  /** Pixels from the middle of the view; x grows west, y grows down. */
  x: number
  y: number
  /** Height over the horizon: 0 on it, 1 overhead. */
  up: number
}

const RAD = Math.PI / 180
/** Looking south and well up, so east is on the left like the sun's path. */
const VIEW_ALTITUDE = 58 * RAD

/** Hot to cool, as [most color index, r, g, b]. Paler than on photographs, as our
    eyes hardly see color in the dark. */
export const STAR_COLORS = [
  [0, 186, 207, 255],
  [0.3, 221, 231, 255],
  [0.75, 255, 250, 240],
  [1.25, 255, 229, 196],
  [Infinity, 255, 206, 160],
] as const

function toVector(rightAscension: number, declination: number): Vector {
  const flat = Math.cos(declination * RAD)
  return [
    flat * Math.cos(rightAscension * RAD),
    flat * Math.sin(rightAscension * RAD),
    Math.sin(declination * RAD),
  ]
}

export function parseStars(list: number[]): Star[] {
  const stars: Star[] = []
  for (let i = 0; i < list.length; i += 4) {
    const colorIndex = list[i + 3]! / 10
    stars.push({
      at: toVector(list[i]! / 10, list[i + 1]! / 10),
      magnitude: list[i + 2]! / 10,
      tint: STAR_COLORS.findIndex(([most]) => colorIndex <= most),
      phase: ((i / 4) * 0.618034) % 1,
    })
  }
  return stars
}

let catalogue: Promise<Star[]> | undefined

/** Fetched on the first dark sky; daytime visitors never download it. */
export function loadStars(): Promise<Star[]> {
  catalogue ??= import('~/data/stars.json')
    .then((module) => parseStars(module.default))
    .catch((error: unknown) => {
      // Try again on the next dark sky rather than staying empty.
      catalogue = undefined
      throw error
    })
  return catalogue
}

/** The same numbers every time, so the Milky Way doesn't change between visits. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Dust {
  at: Vector
  /** 0 to 1. */
  light: number
}

/** Places along the Milky Way, where it really runs: crowded towards its middle,
    thinning out to both sides, in clumps. */
export function scatterMilkyWay(count: number, seed: number): Dust[] {
  const random = seeded(seed)
  const middle = toVector(266.405, -28.936)
  const pole = toVector(192.859, 27.128)
  const ahead = [
    pole[1] * middle[2] - pole[2] * middle[1],
    pole[2] * middle[0] - pole[0] * middle[2],
    pole[0] * middle[1] - pole[1] * middle[0],
  ] as const

  const dust: Dust[] = []
  while (dust.length < count) {
    const along = random() * 2 * Math.PI
    const nearMiddle = (1 + Math.cos(along)) / 2
    const clumps = 0.5 + 0.5 * Math.sin(along * 7 + 1.3 * Math.sin(along * 3))
    if (random() > 0.35 + 0.3 * nearMiddle + 0.35 * clumps) continue
    // Three throws rather than one: most land near the middle of the band.
    const side = (random() + random() + random()) / 1.5 - 1
    const across = side * (11 + 10 * nearMiddle ** 3) * RAD
    const flat = Math.cos(across)
    const [x, y, z] = [0, 1, 2].map(
      (axis) =>
        flat * Math.cos(along) * middle[axis]! +
        flat * Math.sin(along) * ahead[axis]! +
        Math.sin(across) * pole[axis]!
    )
    dust.push({ at: [x!, y!, z!], light: random() * (1 - Math.abs(side)) })
  }
  return dust
}

/** Stereographic view of the sky at a moment; `scale` is pixels per unit. Returns
    where a place on it is, or null for what is down or behind us. */
export function createView(
  date: Date,
  lat: number,
  lon: number,
  scale: number
): (at: Vector) => Spot | null {
  const sidereal = getSiderealDegrees(date, lon) * RAD
  const sinTurn = Math.sin(sidereal)
  const cosTurn = Math.cos(sidereal)
  const sinLat = Math.sin(lat * RAD)
  const cosLat = Math.cos(lat * RAD)
  const sinView = Math.sin(VIEW_ALTITUDE)
  const cosView = Math.cos(VIEW_ALTITUDE)

  return ([x, y, z]) => {
    const west = sinTurn * x - cosTurn * y
    const south = cosTurn * x + sinTurn * y
    const north = z * cosLat - south * sinLat
    const up = z * sinLat + south * cosLat
    if (up < 0) return null

    const ahead = up * sinView - north * cosView
    if (ahead < 0) return null
    const spread = (2 * scale) / (1 + ahead)
    return {
      x: west * spread,
      y: -(up * cosView + north * sinView) * spread,
      up,
    }
  }
}
