import { FEATURES } from '../src/config'
import { getDarkness, getSun } from '../src/utils/sky'

export interface CardsEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

/** The preview card of a page, `/og-images/<name>.png`: with the stars once they are
    out over home, and with a sunset until then. */
export async function serveCard(
  request: Request,
  env: CardsEnv,
  now = new Date()
): Promise<Response> {
  const { lat, lon } = FEATURES.location
  if (getDarkness(getSun(now, lat, lon)) > 0) {
    const url = new URL(request.url)
    url.pathname = url.pathname.replace('/og-images/', '/og-images/night/')
    const night = await env.ASSETS.fetch(new Request(url, request))
    if (night.status !== 404) return night
  }
  return env.ASSETS.fetch(request)
}
