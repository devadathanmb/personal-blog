import { getRelativeTime } from '~/utils/datetime'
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

// What people write on a video rather than what a song is called. "Live", "Remix" and
// "From" are not among these: they say which song it is.
const LABEL =
  '(?:official|music|lyrics?|lyrical|full|video|audio|song|visuali[sz]er|m/?v|hd|hq|4k|\\d{3,4}p)'
/** In brackets: "(Official Video)", "[4K]". A "(Song)" or "(Music)" may be a name. */
const BRACKETED = new RegExp(
  `\\s*[([](?!\\s*(?:song|music|full)\\s*[)\\]])\\s*${LABEL}(?:\\s+${LABEL})*\\s*[)\\]]`,
  'gi'
)
/** At the end, or before a "|": two words or more, as a song can be called "Video". */
const TRAILING = new RegExp(
  `(?:\\s+[-–—:])?\\s+${LABEL}(?:\\s+${LABEL})+\\s*(?=\\||$)`,
  'gi'
)
const HASHTAGS = /(?:\s+#\p{L}[\p{L}\p{M}\p{N}_]*)+$/u

/** Not the one in "(Live | Acoustic)". */
const SEPARATOR = /\|(?![^([]*[)\]])/

const withoutLabels = (name: string) =>
  name.replace(HASHTAGS, '').replace(BRACKETED, '').replace(TRAILING, ' ')

/** A title without what an upload adds to it: "Name - Official Video Song | Film |
    Actors" is "Name". Left as it is when that is not sure to be the song. */
function cleanTitle({ title, artist }: Track): string {
  const [first = '', ...rest] = title.split(SEPARATOR)
  // "Film | Name Song | Singer", but not "Name | Video Song | Singer".
  const isNamedLater = rest.some(
    (part) => /\S\s+song\b/i.test(part) && withoutLabels(` ${part}`).trim()
  )
  let name = withoutLabels(isNamedLater ? title : first).trim()
  const prefix = `${artist} - `
  if (name.toLowerCase().startsWith(prefix.toLowerCase()))
    name = name.slice(prefix.length).trim()
  return name || title
}

/** YouTube calls the channels it makes for artists "Name - Topic". */
const cleanArtist = (artist: string) =>
  withoutLabels(artist.replace(/ - Topic$/, '')).trim() || artist

/** Names are shown whole, on as many lines as they need, unless they are longer than
    any real one: these are some four and six lines on the smallest phone. Counted in
    letters rather than lines, so that what follows a name is never cut off with it. */
const MAX_TITLE = 110
const MAX_ARTIST = 170

/** Cuts a name that is too long after its last whole word. */
function shorten(name: string, max: number): string {
  const letters = [...name]
  if (letters.length <= max) return name
  const start = letters.slice(0, max).join('')
  return `${start.replace(/[\s,]+\S*$/, '')}…`
}

export const getShownTitle = (track: Track) =>
  shorten(cleanTitle(track), MAX_TITLE)

/** Writes "Artist, Another Artist • 7s ago" into a line. It wraps between artists
    before it breaks one up, and the status stays whole. */
export function writeSongBy(line: HTMLElement, { artist, playedAt }: Track) {
  const status = document.createElement('span')
  status.className = 'song-when'
  status.textContent =
    playedAt === null ? 'Now playing' : getRelativeTime(playedAt)
  const names = shorten(cleanArtist(artist), MAX_ARTIST)
    // Places to break a word that has none, so that it can share a line with what
    // follows.
    .replace(/\w{24,}/g, (word) => word.replace(/\w{8}(?=\w{4})/g, '$&\u200b'))
    .split(/(?<=,)\s+/)
    .filter(Boolean)
    .map((text) => {
      const name = document.createElement('span')
      // Isolated, as a name may run from right to left.
      const words = document.createElement('bdi')
      words.textContent = text
      name.append(words)
      return name
    })
  if (names.length) {
    const dot = document.createElement('span')
    dot.className = 'song-dot'
    // The no-break space ties the status to the last word, where the two are text.
    dot.textContent = '\u00a0• '
    status.prepend(dot)
    names.at(-1)!.append(status)
  }
  line.replaceChildren(
    ...(names.length ? names.flatMap((name) => [name, ' ']) : [status])
  )
}
