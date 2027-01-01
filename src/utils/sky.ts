import { FEATURES } from '~/config'
import { getFeature } from '~/utils/features'

import type { CloudLight } from '~/utils/clouds'
import type { CurrentWeather } from '~/utils/weather'

type Rgba = [r: number, g: number, b: number, a: number]
type Rgb = CloudLight['lit']
export type Theme = 'light' | 'dark'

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
  /** Which side it is on, all day and night: 1 (right) around sunset, back to 0
      by midnight, -1 (left) around sunrise. */
  lean: number
}

const DAY_MS = 86_400_000
const RAD = Math.PI / 180

/** Days since noon UTC on 1 January 2000. */
const daysSince2000 = (date: Date) =>
  date.getTime() / DAY_MS + 2440587.5 - 2451545

/** Which part of the turning sky is due south at a longitude. */
export function getSiderealDegrees(date: Date, lon: number): number {
  const hours = 18.697374558 + 24.06570982441908 * daysSince2000(date)
  return (hours % 24) * 15 + lon
}

/** Low-precision solar position, good to a fraction of a degree. */
export function getSun(date: Date, lat: number, lon: number): Sun {
  const days = daysSince2000(date)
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
  const hourAngle = getSiderealDegrees(date, lon) * RAD - rightAscension

  const altitude = Math.asin(
    Math.sin(lat * RAD) * Math.sin(declination) +
      Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hourAngle)
  )
  // Wrap to -180..180 so mornings are negative and evenings positive.
  const wrapped = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle)) / RAD

  return {
    altitude: altitude / RAD,
    arc: Math.max(-1, Math.min(1, wrapped / 90)),
    lean: Math.sin(hourAngle),
  }
}

const STOPS: Record<Theme, [Stop, Stop, ...Stop[]]> = {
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
      top: [118, 176, 234, 0.42],
      glow: [255, 194, 128, 0.38],
      dawnGlow: [255, 226, 204, 0.38],
      accent: [30, 92, 138, 1],
    },
    {
      altitude: 38,
      top: [104, 174, 238, 0.46],
      glow: [255, 240, 204, 0.3],
      accent: [18, 84, 134, 1],
    },
    {
      altitude: 58,
      top: [72, 156, 240, 0.54],
      glow: [255, 253, 244, 0.34],
      accent: [8, 74, 126, 1],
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
      top: [36, 86, 148, 0.47],
      glow: [255, 160, 118, 0.28],
      dawnGlow: [214, 222, 240, 0.25],
      accent: [150, 200, 236, 1],
    },
    {
      altitude: 38,
      top: [34, 92, 156, 0.47],
      glow: [196, 204, 208, 0.17],
      accent: [145, 200, 239, 1],
    },
    {
      altitude: 58,
      top: [26, 96, 178, 0.54],
      glow: [168, 214, 250, 0.22],
      accent: [140, 200, 242, 1],
    },
  ],
}

const OVERCAST: Record<Theme, Rgba> = {
  light: [146, 158, 174, 0.34],
  dark: [58, 68, 84, 0.46],
}

/** Rain clouds are heavier than dry ones: a deeper, bluer grey. */
const RAINY: Record<Theme, Rgba> = {
  light: [112, 134, 164, 0.44],
  dark: [46, 70, 98, 0.6],
}

function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const channel = (i: 0 | 1 | 2 | 3) => a[i] + (b[i] - a[i]) * t
  return [channel(0), channel(1), channel(2), channel(3)]
}

function getColors(sun: Sun, theme: Theme): SkyColors {
  const stops = STOPS[theme]
  let from = stops[0]
  let to = stops[1]
  for (const next of stops.slice(2)) {
    if (sun.altitude <= to.altitude) break
    from = to
    to = next
  }
  const t = Math.max(
    0,
    Math.min(1, (sun.altitude - from.altitude) / (to.altitude - from.altitude))
  )
  const glowOf = (stop: Stop) => (sun.arc < 0 && stop.dawnGlow) || stop.glow

  return {
    top: mix(from.top, to.top, t),
    glow: mix(glowOf(from), glowOf(to), t),
    accent: mix(from.accent, to.accent, t),
  }
}

const toCss = ([r, g, b, a]: Rgba) =>
  `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${a.toFixed(3)})`

/** Custom properties for one theme's sky, muted by whatever cloud and rain there is,
    both from 0 to 1. */
export function getSkyVars(
  sun: Sun,
  theme: Theme,
  { cloud, rain }: { cloud: number; rain: number }
): Record<string, string> {
  const { top, glow, accent } = getColors(sun, theme)
  // Clouds at night are dark, so they only grey the sky while it has light.
  const daylight = getDaylight(sun)
  const overcast = mix(top, OVERCAST[theme], cloud * 0.7 * daylight)
  const wetness = rain && (0.55 + rain * 0.35) * daylight
  const muted = mix(overcast, RAINY[theme], wetness)
  // On a white page the accent has to stand out from a greyer sky.
  const ink = theme === 'light' ? 1 - wetness * 0.4 : 1
  const legible: Rgba = [accent[0] * ink, accent[1] * ink, accent[2] * ink, 1]
  const dimmed: Rgba = [
    glow[0],
    glow[1],
    glow[2],
    glow[3] * (1 - cloud * (0.6 + 0.3 * getRisen(sun))) * (1 - wetness * 0.6),
  ]

  return {
    [`--sky-top-${theme}`]: toCss(muted),
    [`--sky-glow-${theme}`]: toCss(dimmed),
    [`--sky-accent-${theme}`]: toCss(legible),
  }
}

/** Where the sun's edge touches the horizon, allowing for refraction. */
export const HORIZON = -0.833

/** How red the sun looks: 0% well up in the sky, 100% on the horizon. */
export function getRedness({ altitude }: Sun): string {
  return `${Math.round(Math.max(0, Math.min(1, 1 - altitude / 22)) * 100)}%`
}

/** 0 while the sun is low enough to color the clouds, 1 once it is well up, where
    clouds simply hide it. */
function getRisen({ altitude }: Sun): number {
  return Math.max(0, Math.min(1, (altitude - 8) / 12))
}

/** How far the blue thins out around the sun: most when it sits on the horizon. By day
    that is haze. A white page needs more of it, or gold light over blue goes green; on
    a dark one it would go brown instead. */
export function getClearing(sun: Sun, theme: Theme, cloud: number): number {
  const { altitude } = sun
  const low = 0.8 * Math.exp(-(((altitude - 2) / 9) ** 2))
  const haze =
    Math.exp(-(((altitude - 20) / 28) ** 2)) * getRisen(sun) * (1 - cloud)
  return Math.max(low, haze * (theme === 'light' ? 0.68 : 0.34))
}

/** How high up the light comes from: 0 with the sun low, 1 with it overhead. */
export function getHeight({ altitude }: Sun): number {
  const share = Math.max(0, Math.min(1, (altitude - 8) / 50))
  return share * share * (3 - 2 * share)
}

/** How much light the sky has: 0 at night, 1 from just after sunrise. */
function getDaylight({ altitude }: Sun): number {
  return Math.max(0, Math.min(1, (altitude + 10) / 16))
}

/** How dark it is: 0 while the sky has light, 1 once the faint stars are out. */
export function getDarkness({ altitude }: Sun): number {
  return Math.max(0, Math.min(1, (-altitude - 5) / 9))
}

/** The moon's age as a share of its cycle: 0 new, 0.25 half and growing, 0.5 full. */
export function getMoonPhase(date: Date): number {
  const days = daysSince2000(date)
  const elongation = (297.8502 + 12.19074912 * days) * RAD
  const moonAnomaly = (134.9634 + 13.06499295 * days) * RAD
  const sunAnomaly = (357.5291 + 0.98560028 * days) * RAD
  const angle =
    elongation / RAD +
    6.289 * Math.sin(moonAnomaly) -
    2.1 * Math.sin(sunAnomaly) +
    1.274 * Math.sin(2 * elongation - moonAnomaly) +
    0.658 * Math.sin(2 * elongation)
  return (((angle % 360) + 360) % 360) / 360
}

const CLOUD_LIGHT: Record<
  Theme,
  Record<'day' | 'low' | 'night', CloudLight>
> = {
  light: {
    day: { lit: [255, 255, 255], shade: [170, 187, 210], alpha: 0.88 },
    low: { lit: [255, 246, 236], shade: [226, 184, 180], alpha: 0.8 },
    night: { lit: [250, 250, 255], shade: [180, 184, 210], alpha: 0.8 },
  },
  dark: {
    day: { lit: [186, 206, 228], shade: [58, 78, 106], alpha: 0.32 },
    low: { lit: [244, 158, 126], shade: [82, 62, 98], alpha: 0.38 },
    night: { lit: [104, 116, 164], shade: [30, 37, 68], alpha: 0.46 },
  },
}

const RAIN_CLOUD: Record<Theme, CloudLight> = {
  light: { lit: [230, 236, 244], shade: [148, 165, 190], alpha: 0.7 },
  dark: { lit: [124, 148, 178], shade: [28, 42, 62], alpha: 0.38 },
}

function mixLight(from: CloudLight, to: CloudLight, t: number): CloudLight {
  const blend = (a: number, b: number) => a + (b - a) * t
  return {
    lit: [0, 1, 2].map((i) => blend(from.lit[i]!, to.lit[i]!)) as Rgb,
    shade: [0, 1, 2].map((i) => blend(from.shade[i]!, to.shade[i]!)) as Rgb,
    alpha: blend(from.alpha, to.alpha),
  }
}

/** What the clouds look like in this light: white, then lit from below, then
    in moonlight. Rain (0 to 1) makes them heavier. */
export function getCloudLight(sun: Sun, theme: Theme, rain = 0): CloudLight {
  const { day, low, night } = CLOUD_LIGHT[theme]
  const { altitude } = sun
  const [from, to, t] =
    altitude > 3
      ? [low, day, Math.min(1, (altitude - 3) / 14)]
      : [night, low, Math.max(0, (altitude + 9) / 12)]
  const wetness = rain && (0.5 + rain * 0.4) * getDaylight(sun)
  return mixLight(mixLight(from, to, t), RAIN_CLOUD[theme], wetness)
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
  if (code >= 80 && code <= 82) return 0.5 + (code - 80) * 0.25
  if (code >= 61 && code <= 67) return code >= 65 ? 1 : code >= 63 ? 0.75 : 0.5
  if (code >= 51 && code <= 57) return 0.3
  return 0
}

/** What a sky has to have at least to be called partly cloudy. */
const PARTLY = 0.3

/** Share of the sky covered, from 0 to 1. The forecast sometimes reports rain
    and next to no cloud, but rain never falls out of a clear sky. Nor does the page say
    "partly cloudy" under one. */
export function getCover({
  code,
  cloudCover,
}: Pick<CurrentWeather, 'code' | 'cloudCover'>): number {
  const rain = getRain(code)
  const isPartly = code === 1 || code === 2
  const least = rain ? 0.7 + rain * 0.3 : isPartly ? PARTLY : 0
  return Math.max(least, cloudCover / 100)
}

export function getHomeCoords(): { lat: number; lon: number } | null {
  const home = getFeature(FEATURES.location)
  return home && { lat: home.lat, lon: home.lon }
}
