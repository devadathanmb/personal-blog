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

async function fetchFirstListen(path: string): Promise<Listen | null> {
  const res = await fetch(`https://api.listenbrainz.org/1/user/${path}`)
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
    const playing = await fetchFirstListen(`${user}/playing-now`)
    const listen =
      playing ?? (await fetchFirstListen(`${user}/listens?count=1`))
    if (!listen) return null

    const { track_name: title, artist_name: artist } = listen.track_metadata
    return {
      title,
      artist,
      playedAt: playing ? null : (listen.listened_at ?? null),
    }
  } catch (err) {
    console.error('Error fetching ListenBrainz data:', err)
    return null
  }
}
