import { expect, test } from '@playwright/test'
import { LiveWatching } from '../../worker/live-watching'
import worker from '../../worker'

test('playback ignores outdated events, prefers playing and expires to history', async () => {
  const store = new Map<string, unknown>()
  const live = new LiveWatching({
    storage: {
      get: async <T>(key: string) => store.get(key) as T | undefined,
      put: async (key, value) => {
        store.set(key, value)
      },
    },
    blockConcurrencyWhile: (run) => run(),
  })
  const now = Date.now()
  const send = async (
    kind: string,
    title: string,
    age: number,
    device = 'phone',
    paused = false
  ) => {
    const response = await live.fetch(
      new Request('https://local/', {
        method: 'POST',
        body: JSON.stringify({
          NotificationType: kind,
          ItemType: 'Movie',
          Name: title,
          ItemId: title,
          DeviceId: device,
          IsPaused: paused,
          PlaybackPositionTicks: 12,
          RunTimeTicks: 100,
          UtcTimestamp: new Date(now - age).toISOString(),
        }),
      })
    )
    expect(response.status).toBe(204)
  }
  const read = async () =>
    (await live.fetch(new Request('https://local/'))).json()
  await send('PlaybackStart', 'A', 6000)
  await send('PlaybackStart', 'B', 5000)
  await send('PlaybackStop', 'A', 4000)
  await send('PlaybackProgress', 'C', 3000, 'tv', true)
  expect((await read()).current.title).toBe('B')
  await send('PlaybackStop', 'B', 2000)
  await send('PlaybackProgress', 'B', 2500)
  expect((await read()).current.title).toBe('C')
  // The paused device last reported at now - 3000; exactly three minutes later it expires.
  const original = Date.now
  try {
    Date.now = () => now - 3000 + 180_000
    expect((await read()).current).toBeNull()
    const latest = {
      title: 'Last watched',
      subtitle: 'Movie',
      watchedAt: now / 1000,
    }
    const response = await worker.fetch(
      new Request('https://local/api/watching'),
      {
        ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
        LIVE_WATCHING: { idFromName: (name) => name, get: () => live },
        WATCH_HISTORY: {
          get: async () => ({ activity: 'fixture', latest }),
          put: async () => {
            throw new Error('Visitor reads must not write history')
          },
        },
      }
    )
    expect(await response.json()).toEqual({ latest, current: null })
  } finally {
    Date.now = original
  }
})
