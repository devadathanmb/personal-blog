import { FEATURES } from '~/config'

import type { CurrentWeather } from '~/utils/weather'

type Rgba = [r: number, g: number, b: number, a: number]
type Theme = 'light' | 'dark'

interface SkyColors {
  /** Tint at the very top of the page. */
  top: Rgba
  /** Soft light around the sun, lower down. */
  glow: Rgba
  /** Opaque accent for underlines, the active nav item and selection. */
  accent: Rgba
}

interface Stop extends SkyColors {
  /** Sun altitude in degrees. */
  altitude: number
  /** Morning light is pinker than evening light. */
  dawnGlow?: Rgba
}

export interface Sun {
  /** Degrees above the horizon; negative after sunset. */
  altitude: number
  /** -1 at sunrise (east, left), 0 at noon, 1 at sunset (west, right). */
  arc: number
}

const DAY_MS = 86_400_000
const RAD = Math.PI / 180

/** Low-precision solar position, good to a fraction of a degree. */
export function getSun(date: Date, lat: number, lon: number): Sun {
  const days = date.getTime() / DAY_MS + 2440587.5 - 2451545
  const meanLongitude = 280.46 + 0.9856474 * days
  const meanAnomaly = (357.528 + 0.9856003 * days) * RAD
  const longitude =
    (meanLongitude +
      1.915 * Math.sin(meanAnomaly) +
      0.02 * Math.sin(2 * meanAnomaly)) *
    RAD
  const obliquity = 23.439 * RAD
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(longitude),
    Math.cos(longitude)
  )
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude))
  const siderealDegrees = (18.697374558 + 24.06570982441908 * days) * 15 + lon
  const hourAngle = siderealDegrees * RAD - rightAscension

  const altitude = Math.asin(
    Math.sin(lat * RAD) * Math.sin(declination) +
      Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hourAngle)
  )
  // Wrap to -180..180 so mornings are negative and evenings positive.
  const wrapped = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle)) / RAD

  return {
    altitude: altitude / RAD,
    arc: Math.max(-1, Math.min(1, wrapped / 90)),
  }
}

const STOPS: Record<Theme, Stop[]> = {
  light: [
    {
      altitude: -16,
      top: [70, 84, 146, 0.3],
      glow: [120, 130, 190, 0],
      accent: [64, 76, 144, 1],
    },
    {
      altitude: -5,
      top: [98, 106, 176, 0.32],
      glow: [236, 112, 100, 0.32],
      dawnGlow: [234, 122, 156, 0.28],
      accent: [126, 52, 74, 1],
    },
    {
      altitude: 1,
      top: [124, 146, 208, 0.32],
      glow: [252, 138, 86, 0.42],
      dawnGlow: [250, 138, 126, 0.38],
      accent: [142, 52, 28, 1],
    },
    {
      altitude: 8,
      top: [132, 176, 226, 0.34],
      glow: [255, 178, 92, 0.42],
      accent: [122, 68, 8, 1],
    },
    {
      altitude: 22,
      top: [126, 186, 236, 0.38],
      glow: [255, 224, 158, 0.24],
      accent: [30, 92, 138, 1],
    },
    {
      altitude: 60,
      top: [112, 182, 240, 0.42],
      glow: [255, 240, 196, 0.2],
      accent: [16, 90, 144, 1],
    },
  ],
  dark: [
    {
      altitude: -16,
      top: [30, 40, 92, 0.44],
      glow: [60, 70, 130, 0],
      accent: [168, 180, 234, 1],
    },
    {
      altitude: -5,
      top: [48, 48, 112, 0.46],
      glow: [204, 80, 104, 0.3],
      dawnGlow: [190, 76, 116, 0.32],
      accent: [226, 164, 178, 1],
    },
    {
      altitude: 1,
      top: [46, 64, 124, 0.46],
      glow: [234, 104, 88, 0.33],
      dawnGlow: [218, 98, 84, 0.34],
      accent: [240, 164, 132, 1],
    },
    {
      altitude: 8,
      top: [44, 84, 140, 0.44],
      glow: [236, 134, 104, 0.29],
      accent: [236, 188, 126, 1],
    },
    {
      altitude: 22,
      top: [38, 92, 148, 0.44],
      glow: [196, 190, 196, 0.09],
      accent: [150, 200, 236, 1],
    },
    {
      altitude: 60,
      top: [36, 98, 160, 0.45],
      glow: [130, 190, 232, 0.09],
      accent: [140, 200, 242, 1],
    },
  ],
}

const OVERCAST: Record<Theme, Rgba> = {
  light: [146, 158, 174, 0.34],
  dark: [58, 68, 84, 0.46],
}

const mix = (a: Rgba, b: Rgba, t: number) =>
  a.map((value, i) => value + (b[i] - value) * t) as Rgba

function getColors(sun: Sun, theme: Theme): SkyColors {
  const stops = STOPS[theme]
  const last = stops.length - 1
  const altitude = Math.max(
    stops[0].altitude,
    Math.min(stops[last].altitude, sun.altitude)
  )
  const upper = Math.max(
    1,
    stops.findIndex((stop) => stop.altitude >= altitude)
  )
  const from = stops[upper - 1]
  const to = stops[upper]
  const t = (altitude - from.altitude) / (to.altitude - from.altitude)
  const glowOf = (stop: Stop) => (sun.arc < 0 && stop.dawnGlow) || stop.glow

  return {
    top: mix(from.top, to.top, t),
    glow: mix(glowOf(from), glowOf(to), t),
    accent: mix(from.accent, to.accent, t),
  }
}

const toCss = ([r, g, b, a]: Rgba) =>
  `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${a.toFixed(3)})`

/** Custom properties for one theme's sky, muted by whatever cloud there is. */
export function getSkyVars(
  sun: Sun,
  theme: Theme,
  weather: CurrentWeather | null
): Record<string, string> {
  const { top, glow, accent } = getColors(sun, theme)
  const cloud = weather ? weather.cloudCover / 100 : 0
  // Clouds at night are dark, so they only grey the sky while it has light.
  const daylight = Math.max(0, Math.min(1, (sun.altitude + 10) / 16))
  const muted = mix(top, OVERCAST[theme], cloud * 0.7 * daylight)
  const dimmed: Rgba = [glow[0], glow[1], glow[2], glow[3] * (1 - cloud * 0.6)]

  return {
    [`--sky-top-${theme}`]: toCss(muted),
    [`--sky-glow-${theme}`]: toCss(dimmed),
    [`--sky-accent-${theme}`]: toCss(accent),
  }
}

/** How far the blue thins out around the sun: most when it sits on the horizon. */
export function getClearing({ altitude }: Sun): number {
  return 0.8 * Math.exp(-(((altitude - 2) / 9) ** 2))
}

/** What you'd call this part of the day, looking up. */
export function describeSun({ altitude, arc }: Sun): string {
  const morning = arc < 0
  if (altitude < -12) return 'night'
  if (altitude < -1) return morning ? 'first light' : 'last light'
  if (altitude < 5) return morning ? 'sunrise' : 'sunset'
  if (altitude < 14) return 'golden hour'
  if (Math.abs(arc) < 0.2) return 'midday'
  return morning ? 'morning' : 'afternoon'
}

/** Rain strength from a WMO weather code: 0 (dry) to 1 (downpour). */
export function getRain(code: number): number {
  if (code >= 95) return 1
  if (code >= 80 && code <= 82) return [0.5, 0.75, 1][code - 80]
  if (code >= 61 && code <= 67) return code >= 65 ? 1 : code >= 63 ? 0.75 : 0.5
  if (code >= 51 && code <= 57) return 0.3
  return 0
}

export function getHomeCoords(): { lat: number; lon: number } | null {
  const { location } = FEATURES
  if (!Array.isArray(location) || !location[0]) return null
  const { lat, lon } = location[1]
  return lat === undefined || lon === undefined ? null : { lat, lon }
}
