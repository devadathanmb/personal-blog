// WMO code upper-bound → [dayIcon, nightIcon]
const WMO_MAP: [number, string, string][] = [
  [0, 'i-meteocons-clear-day-fill', 'i-meteocons-clear-night-fill'],
  [
    2,
    'i-meteocons-partly-cloudy-day-fill',
    'i-meteocons-partly-cloudy-night-fill',
  ],
  [3, 'i-meteocons-overcast-day-fill', 'i-meteocons-overcast-night-fill'],
  [48, 'i-meteocons-fog-day-fill', 'i-meteocons-fog-night-fill'],
  [67, 'i-meteocons-drizzle-fill', 'i-meteocons-drizzle-fill'],
  [77, 'i-meteocons-snow-fill', 'i-meteocons-snow-fill'],
  [82, 'i-meteocons-rain-fill', 'i-meteocons-rain-fill'],
  [86, 'i-meteocons-snow-fill', 'i-meteocons-snow-fill'],
  [
    99,
    'i-meteocons-thunderstorms-day-fill',
    'i-meteocons-thunderstorms-night-fill',
  ],
]
const FALLBACK_DAY = 'i-meteocons-thunderstorms-day-fill'
const FALLBACK_NIGHT = 'i-meteocons-thunderstorms-night-fill'

export function weatherIcon(code: number, isDay: boolean): string {
  const entry = WMO_MAP.find(([max]) => code <= max)
  if (!entry) return isDay ? FALLBACK_DAY : FALLBACK_NIGHT
  return isDay ? entry[1] : entry[2]
}

// Unique icon classes — imported by unocss.config.ts for the safelist
export const WEATHER_ICON_CLASSES = [
  ...new Set([
    ...WMO_MAP.flatMap(([, day, night]) => [day, night]),
    FALLBACK_DAY,
    FALLBACK_NIGHT,
  ]),
]

export interface CurrentWeather {
  temp: number
  code: number
  isDay: boolean
  /** Percent of the sky covered. */
  cloudCover: number
}

// Quiet single-color icons for the homepage: [upper WMO code, day, night].
const GLYPHS: [number, string, string][] = [
  [0, 'i-ri-sun-line', 'i-ri-moon-line'],
  [2, 'i-ri-sun-cloudy-line', 'i-ri-moon-cloudy-line'],
  [3, 'i-ri-cloudy-line', 'i-ri-cloudy-line'],
  [48, 'i-ri-mist-line', 'i-ri-mist-line'],
  [57, 'i-ri-drizzle-line', 'i-ri-drizzle-line'],
  [94, 'i-ri-heavy-showers-line', 'i-ri-heavy-showers-line'],
  [99, 'i-ri-thunderstorms-line', 'i-ri-thunderstorms-line'],
]

export function weatherGlyph({
  code,
  isDay,
}: Pick<CurrentWeather, 'code' | 'isDay'>): string {
  const [, day, night] = GLYPHS.find(([max]) => code <= max) ?? GLYPHS[0]
  return isDay ? day : night
}

/** Imported by unocss.config.ts for the safelist. */
export const WEATHER_GLYPH_CLASSES = GLYPHS.flatMap(([, day, night]) => [
  day,
  night,
])

/** The weather in the words you'd use to someone on the phone. */
export function describeWeather({ code, isDay }: CurrentWeather): string {
  if (code >= 95) return 'thundering'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'raining'
  if (code >= 51 && code <= 57) return 'drizzling'
  if (code === 45 || code === 48) return 'foggy'
  if (code === 3) return 'cloudy'
  if (code > 0) return 'partly cloudy'
  return isDay ? 'sunny' : 'clear'
}

const CACHE_MS = 15 * 60 * 1000
const pending = new Map<string, Promise<CurrentWeather | null>>()

function readCache(key: string): CurrentWeather | null {
  try {
    const { at, weather } = JSON.parse(sessionStorage.getItem(key) ?? '')
    return Date.now() - at < CACHE_MS ? weather : null
  } catch {
    return null
  }
}

async function requestWeather(
  key: string,
  lat: number,
  lon: number
): Promise<CurrentWeather | null> {
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast')
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current: 'temperature_2m,weather_code,is_day,cloud_cover',
      timezone: 'auto',
    }).toString()

    const res = await fetch(url)
    if (!res.ok) return null
    const { current } = await res.json()
    const weather: CurrentWeather = {
      temp: Math.round(current.temperature_2m),
      code: current.weather_code,
      isDay: current.is_day === 1,
      cloudCover: current.cloud_cover,
    }
    try {
      sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), weather }))
    } catch {
      // Storage can be blocked; the reading still works, just uncached.
    }
    return weather
  } catch {
    return null
  }
}

/** Current weather, shared by everything on the page and kept for 15 minutes. */
export function fetchWeather(
  lat: number,
  lon: number
): Promise<CurrentWeather | null> {
  const key = `weather:${lat},${lon}`
  const cached = readCache(key)
  if (cached) return Promise.resolve(cached)

  let request = pending.get(key)
  if (!request) {
    request = requestWeather(key, lat, lon).finally(() => pending.delete(key))
    pending.set(key, request)
  }
  return request
}
