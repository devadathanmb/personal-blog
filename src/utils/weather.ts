export interface CurrentWeather {
  temp: number
  code: number
  isDay: boolean
  /** Percent of the sky covered. */
  cloudCover: number
}

// [upper WMO code, day, night]
const ICONS: [number, string, string][] = [
  [0, 'i-ph-sun-duotone', 'i-ph-moon-stars-duotone'],
  [2, 'i-ph-cloud-sun-duotone', 'i-ph-cloud-moon-duotone'],
  [3, 'i-ph-cloud-duotone', 'i-ph-cloud-duotone'],
  [48, 'i-ph-cloud-fog-duotone', 'i-ph-cloud-fog-duotone'],
  [94, 'i-ph-cloud-rain-duotone', 'i-ph-cloud-rain-duotone'],
  [99, 'i-ph-cloud-lightning-duotone', 'i-ph-cloud-lightning-duotone'],
]

export function weatherIcon({
  code,
  isDay,
}: Pick<CurrentWeather, 'code' | 'isDay'>): string {
  const [, day, night] = ICONS.find(([max]) => code <= max) ?? ICONS[0]
  return isDay ? day : night
}

/** Imported by unocss.config.ts for the safelist. */
export const WEATHER_ICON_CLASSES = [
  ...new Set(ICONS.flatMap(([, day, night]) => [day, night])),
]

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
