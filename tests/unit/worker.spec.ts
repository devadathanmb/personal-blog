import { expect, test } from '@playwright/test'

import worker from '../../worker'
import { serveCard } from '../../worker/cards'
import { latestWatched } from '../../worker/simkl'
import { handleWebhook } from '../../worker/webhook'

type Env = Parameters<typeof worker.fetch>[1]

const latest = { title: 'Last', subtitle: 'Movie', watchedAt: 1_700_000_000 }

/** A Worker environment that records what reaches storage. */
function createEnv(overrides: Partial<Env> = {}) {
  const forwarded: string[] = []
  const written: string[] = []
  const env: Env = {
    JELLYFIN_WEBHOOK_SECRET: 'secret',
    JELLYFIN_USER_ID: 'AB-12',
    ASSETS: { fetch: async () => new Response('asset') },
    WATCH_HISTORY: {
      get: async () => ({ activity: '{"all":"1"}', latest }),
      put: async (_key, value) => {
        written.push(value)
      },
    },
    LIVE_WATCHING: {
      idFromName: (name) => name,
      get: () => ({
        fetch: async (request) => {
          if (request.method !== 'POST') return Response.json({ current: null })
          forwarded.push(await request.text())
          return new Response(null, { status: 204 })
        },
      }),
    },
    ...overrides,
  }
  return { env, forwarded, written }
}

const post = (body: string, secret = 'secret') =>
  new Request('https://site.test/api/watching/webhook', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}` },
    body,
  })

test.describe('webhook', () => {
  test('forwards events from the configured user, however the id is written', async () => {
    const { env, forwarded } = createEnv()
    const body = JSON.stringify({ UserId: 'ab12' })
    expect((await handleWebhook(post(body), env)).status).toBe(204)
    expect(forwarded).toEqual([body])
  })

  test('accepts but ignores other users', async () => {
    const { env, forwarded } = createEnv()
    const body = JSON.stringify({ UserId: 'someone-else' })
    expect((await handleWebhook(post(body), env)).status).toBe(204)
    expect(forwarded).toEqual([])
  })

  for (const [name, request, status] of [
    ['a wrong secret', () => post('{"UserId":"ab12"}', 'wrong'), 401],
    ['a longer secret', () => post('{"UserId":"ab12"}', 'secret2'), 401],
    ['broken JSON', () => post('{'), 400],
    ['a list', () => post('[]'), 400],
    ['a missing user', () => post('{}'), 400],
    ['a huge body', () => post('x'.repeat(40_000)), 413],
    [
      'a read',
      () => new Request('https://site.test/api/watching/webhook'),
      405,
    ],
  ] as const) {
    test(`rejects ${name}`, async () => {
      const { env, forwarded } = createEnv()
      expect((await handleWebhook(request(), env)).status).toBe(status)
      expect(forwarded).toEqual([])
    })
  }

  test('stays closed until it is configured', async () => {
    const { env } = createEnv({ JELLYFIN_WEBHOOK_SECRET: undefined })
    expect((await handleWebhook(post('{}', 'undefined'), env)).status).toBe(503)
  })
})

test.describe('watching', () => {
  const read = (method = 'GET') =>
    new Request('https://site.test/api/watching', { method })

  test('answers from history when nothing is playing', async () => {
    const response = await worker.fetch(read(), createEnv().env)
    expect(await response.json()).toEqual({ latest, current: null })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  test('is unavailable, not empty, when storage fails', async () => {
    const { env } = createEnv({
      WATCH_HISTORY: {
        get: async () => {
          throw new Error('KV is down')
        },
        put: async () => undefined,
      },
    })
    expect((await worker.fetch(read(), env)).status).toBe(503)
  })

  test('HEAD has no body and other methods are refused', async () => {
    const { env } = createEnv()
    const head = await worker.fetch(read('HEAD'), env)
    expect([head.status, await head.text()]).toEqual([200, ''])
    expect((await worker.fetch(read('DELETE'), env)).status).toBe(405)
  })
})

test.describe('history refresh', () => {
  const realFetch = globalThis.fetch
  test.afterEach(() => {
    globalThis.fetch = realFetch
  })

  const refresh = async (activities: unknown, library: Response) => {
    const paths: string[] = []
    globalThis.fetch = async (input) => {
      const { pathname } = new URL(String(input))
      paths.push(pathname)
      return pathname === '/sync/activities'
        ? Response.json(activities)
        : library
    }
    const { env, written } = createEnv({
      SIMKL_CLIENT_ID: 'id',
      SIMKL_ACCESS_TOKEN: 'token',
    })
    const error = await worker.scheduled(null, env).catch((e: unknown) => e)
    return { paths, written, error }
  }

  test('leaves the library alone while nothing changed', async () => {
    const { paths, written } = await refresh({ all: '1' }, Response.json({}))
    expect(paths).toEqual(['/sync/activities'])
    expect(written).toEqual([])
  })

  test('stores the latest watch after a change', async () => {
    const { written } = await refresh(
      { all: '2' },
      Response.json({
        movies: [
          { last_watched_at: '2026-01-02T00:00:00Z', movie: { title: 'New' } },
        ],
      })
    )
    expect(JSON.parse(written[0] ?? '')).toMatchObject({
      activity: '{"all":"2"}',
      latest: { title: 'New' },
    })
  })

  test('keeps the last good snapshot when SIMKL fails', async () => {
    const { written, error } = await refresh(
      { all: '2' },
      new Response(null, { status: 500 })
    )
    expect(error).toBeInstanceOf(Error)
    expect(written).toEqual([])
  })
})

test.describe('share cards', () => {
  const noon = new Date('2027-01-01T12:00:00+05:30')
  const night = new Date('2027-01-01T21:30:00+05:30')
  const ask = (path: string) => new Request(`https://site.test${path}`)

  /** Static files that answer with their own path. */
  const assets = (...files: string[]) => ({
    ASSETS: {
      fetch: async (request: Request) => {
        const { pathname } = new URL(request.url)
        return files.includes(pathname)
          ? new Response(pathname)
          : new Response('Not found', { status: 404 })
      },
    },
  })
  const both = assets('/og-images/cs50.png', '/og-images/night/cs50.png')

  for (const [name, at, file] of [
    ['the sunset by day', noon, '/og-images/cs50.png'],
    ['the stars once it is dark in Kerala', night, '/og-images/night/cs50.png'],
  ] as const) {
    test(`show ${name}`, async () => {
      const response = await serveCard(ask('/og-images/cs50.png'), both, at)
      expect(await response.text()).toBe(file)
    })
  }

  test('fall back to the one there is', async () => {
    const response = await serveCard(
      ask('/og-images/custom.png'),
      assets('/og-images/custom.png'),
      night
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('/og-images/custom.png')
  })

  test('are missing when there is none', async () => {
    const response = await serveCard(ask('/og-images/no.png'), both, night)
    expect(response.status).toBe(404)
  })
})

test('the latest watch is the newest dated one across lists', () => {
  expect(
    latestWatched({
      movies: [
        { last_watched_at: '2026-01-01T00:00:00Z', movie: { title: 'Older' } },
        null,
        { movie: { title: 'Never watched' } },
      ],
      shows: [
        {
          last_watched_at: '2026-01-03T00:00:00Z',
          last_watched: 'S01E02',
          show: { title: 'Newest' },
        },
        { last_watched_at: 'not a date', show: { title: 'Broken' } },
      ],
      anime: 'nonsense',
    })
  ).toEqual({
    title: 'Newest',
    subtitle: 'S01E02',
    watchedAt: Date.parse('2026-01-03T00:00:00Z') / 1000,
  })
  expect(latestWatched(null)).toBeNull()
})
