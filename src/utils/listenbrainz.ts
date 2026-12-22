interface Listen {
  listened_at?: number
  track_metadata: { track_name: string; artist_name: string }
}

export interface Track {
  title: string
  artist: string
  /** Unix seconds; null while the track is playing. */
  playedAt: number | null
}

const TIMEOUT_MS = 10_000
const CACHE_MS = 12 * 60 * 60 * 1000
const cacheKey = (username: string) => `track:${username}`

/** The last track seen in this browser, to show while a fresh one loads. */
export function getCachedTrack(username: string): Track | null {
  try {
    const cached = localStorage.getItem(cacheKey(username))
    if (!cached) return null
    const { at, track } = JSON.parse(cached) as { at: number; track: Track }
    if (Date.now() - at > CACHE_MS) return null
    // It was playing then; that says nothing about now.
    return { ...track, playedAt: track.playedAt ?? Math.floor(at / 1000) }
  } catch {
    return null
  }
}

function cacheTrack(username: string, track: Track) {
  try {
    localStorage.setItem(
      cacheKey(username),
      JSON.stringify({ at: Date.now(), track })
    )
  } catch {
    // Storage can be blocked; the track still shows, just not instantly.
  }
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
      playedAt: playing ? null : (listen.listened_at ?? null),
    }
    cacheTrack(username, track)
    return track
  } catch (err) {
    console.error('Error fetching ListenBrainz data:', err)
    return null
  }
}
