// The bright stars over home, at their real places. The list (Hipparcos, brighter
// than magnitude 4.2, via github.com/ofrohn/d3-celestial) is flat triples of
// right ascension, declination and magnitude, each times ten, brightest first.
import { getSiderealDegrees } from '~/utils/sky'

export interface Star {
  /** Its place in the list, the same whatever else is up. */
  id: number
  /** Pixels from the middle of the view; x grows west, y grows down. */
  x: number
  y: number
  magnitude: number
}

const RAD = Math.PI / 180
/** Looking south and well up, so east is on the left like the sun's path. */
const VIEW_ALTITUDE = 58 * RAD

let catalogue: Promise<number[]> | undefined

/** Fetched on the first dark sky; daytime visitors never download it. */
export function loadStars(): Promise<number[]> {
  catalogue ??= import('~/data/stars.json')
    .then((module) => module.default)
    .catch((error: unknown) => {
      // Try again on the next dark sky rather than staying empty.
      catalogue = undefined
      throw error
    })
  return catalogue
}

/** Stereographic view of the sky at a moment; `scale` is pixels per unit. */
export function projectStars(
  stars: number[],
  date: Date,
  lat: number,
  lon: number,
  scale: number
): Star[] {
  const sidereal = getSiderealDegrees(date, lon) * RAD
  const sinLat = Math.sin(lat * RAD)
  const cosLat = Math.cos(lat * RAD)
  const sinView = Math.sin(VIEW_ALTITUDE)
  const cosView = Math.cos(VIEW_ALTITUDE)

  const visible: Star[] = []
  for (let i = 0; i < stars.length; i += 3) {
    const hourAngle = sidereal - (stars[i]! / 10) * RAD
    const declination = (stars[i + 1]! / 10) * RAD
    const sinDec = Math.sin(declination)
    const cosDec = Math.cos(declination)

    const west = cosDec * Math.sin(hourAngle)
    const north = sinDec * cosLat - cosDec * Math.cos(hourAngle) * sinLat
    const up = sinDec * sinLat + cosDec * Math.cos(hourAngle) * cosLat
    if (up < 0) continue

    const ahead = up * sinView - north * cosView
    if (ahead < 0) continue
    const spread = (2 * scale) / (1 + ahead)
    visible.push({
      id: i / 3,
      x: west * spread,
      y: -(up * cosView + north * sinView) * spread,
      magnitude: stars[i + 2]! / 10,
    })
  }
  return visible
}
