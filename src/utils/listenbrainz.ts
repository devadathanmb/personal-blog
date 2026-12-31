import { local } from '~/utils/storage'

interface Listen {
  listened_at?: number
  track_metadata: {
    track_name: string
    artist_name: string
    additional_info?: { origin_url?: string }
  }
}

export interface Track {
  title: string
  artist: string
  /** Where to hear it. */
  url: string
  /** Unix seconds; null while the track is playing. */
  playedAt: number | null
}

const YOUTUBE_HOSTS = ['music.youtube.com', 'www.youtube.com', 'youtu.be']

/**
 * The video it was played from, when that is one anybody can open: a scrobble
 * can also come from a private server, or a phone that doesn't say. A song that
 * was started from a search or a playlist only names that page.
 */
function getSourceUrl({ track_metadata }: Listen): string | null {
  const source = track_metadata.additional_info?.origin_url
  if (!source || !URL.canParse(source)) return null
  const url = new URL(source)
  if (url.protocol !== 'https:' || !YOUTUBE_HOSTS.includes(url.hostname))
    return null
  // Only the video: the rest would drop people into my own mix.
  const video = url.searchParams.get('v')
  if (url.hostname === 'youtu.be' ? url.pathname === '/' : !video) return null
  url.search = video ? new URLSearchParams({ v: video }).toString() : ''
  return url.href
}

const getSearchUrl = (title: string, artist: string) =>
  `https://music.youtube.com/search?${new URLSearchParams({ q: `${title} ${artist}` })}`

const TIMEOUT_MS = 10_000
const CACHE_MS = 12 * 60 * 60 * 1000
const cacheKey = (username: string) => `track:${username}`

/** The last track seen in this browser, to show while a fresh one loads. */
export function getCachedTrack(username: string): Track | null {
  try {
    const cached = local.get(cacheKey(username))
    if (!cached) return null
    const { at, track } = JSON.parse(cached) as { at: number; track: Track }
    if (Date.now() - at > CACHE_MS || !track.url) return null
    // It was playing then; that says nothing about now.
    return { ...track, playedAt: track.playedAt ?? Math.floor(at / 1000) }
  } catch {
    return null
  }
}

function cacheTrack(username: string, track: Track) {
  local.set(cacheKey(username), JSON.stringify({ at: Date.now(), track }))
}

async function fetchFirstListen(path: string): Promise<Listen | null> {
  const res = await fetch(`https://api.listenbrainz.org/1/user/${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { payload?: { listens?: Listen[] } }
  return data.payload?.listens?.[0] ?? null
}

/**
 * The track playing now, else the last one played, else null (also on failure).
 * ListenBrainz reads are public: no key or token.
 */
export async function fetchRecentTrack(
  username: string
): Promise<Track | null> {
  const user = encodeURIComponent(username)

  try {
    // Asked together, as the API can take seconds to answer. Either one failing
    // still leaves the other.
    const recent = fetchFirstListen(`${user}/listens?count=1`)
    recent.catch(() => null)
    const playing = await fetchFirstListen(`${user}/playing-now`).catch(
      () => null
    )
    const listen = playing ?? (await recent)
    if (!listen) return null

    const { track_name: title, artist_name: artist } = listen.track_metadata
    const track: Track = {
      title,
      artist,
      url: getSourceUrl(listen) ?? getSearchUrl(title, artist),
      playedAt: playing ? null : (listen.listened_at ?? null),
    }
    cacheTrack(username, track)
    return track
  } catch (err) {
    console.error('Error fetching ListenBrainz data:', err)
    return null
  }
}
