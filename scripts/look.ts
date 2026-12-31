// Shows what a change looks like, in one picture:
//
//   pnpm look                       the homepage: desktop and phone, dark and light
//   pnpm look /now/ --phone --dark  just one of the four
//   pnpm look --help                the hour, the weather, a song, close-ups, motion
//
// The page can't tell it from a visit, but nothing outside answers: weather and
// music are made up here, so that two looks differ only by the code.
import { execFileSync, spawn } from 'node:child_process'
import { globSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs, stripVTControlCharacters } from 'node:util'

import { chromium } from '@playwright/test'
import sharp from 'sharp'

import type { Browser, Page } from '@playwright/test'

const HELP = `pnpm look [path] [options]

What to look at (default: / on desktop and phone, in dark and light)
  --phone, --desktop, --dark, --light   only these
  --zoom <selector>   only this part of the page, enlarged, wherever it is;
                      \`--zoom body\` is the whole page, cut into columns
  --built             the production build, built first, instead of the dev server

What is going on
  --at <HH:MM>        the hour in Kerala
  --on <YYYY-MM-DD>   another day than today, together with --at
  --weather <kind>    clear (default), partly, cloudy, fog, drizzle, rain, storm
  --playing           a song is playing
  --still             the visitor prefers reduced motion
  --live              real weather, music and GitHub instead of made-up ones

What happens
  --do <code>         Playwright code to run first, with \`page\` at hand:
                      --do "await page.hover('.main-nav a')"
  --wait <ms>         how long a page gets to settle, also one that --do led to
                      (default 6500; the homepage's sky needs 5500 to arrive)
  --film <seconds>    twelve moments of what happens during --do, and a video

Prints where the picture is. Fails if the page has errors.`

function readArgs() {
  try {
    return parseArgs({
      // pnpm hands a `--` on as it is.
      args: process.argv.slice(2).filter((arg) => arg !== '--'),
      allowPositionals: true,
      options: {
        phone: { type: 'boolean' },
        desktop: { type: 'boolean' },
        dark: { type: 'boolean' },
        light: { type: 'boolean' },
        zoom: { type: 'string' },
        built: { type: 'boolean' },
        at: { type: 'string' },
        on: { type: 'string' },
        weather: { type: 'string', default: 'clear' },
        playing: { type: 'boolean', default: false },
        still: { type: 'boolean' },
        live: { type: 'boolean' },
        do: { type: 'string' },
        wait: { type: 'string', default: '6500' },
        film: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch (error) {
    return fail(`${(error as Error).message}\nSee pnpm look --help`)
  }
}
const { positionals, values: options } = readArgs()

const OUTPUT = 'test-results/look'
const BUILT_PORT = 4330
const SCREENS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 800 },
}
/** Space around a close-up, in CSS pixels: glows and notes reach past their box. */
const MARGIN = 48
/** Longer pictures than this are cut into columns, side by side. */
const TALLEST = 1600
/** Agents see pictures at about this size, so more would be thrown away. */
const LONGEST_SIDE = 2000
const FILM_FRAMES = 12
/** Enough for a hover to fade in, or for a click to lead somewhere. */
const REACTION_MS = 600

/** WMO code and share of the sky covered. */
const WEATHER: Record<string, readonly [code: number, cover: number]> = {
  clear: [0, 0],
  partly: [2, 45],
  cloudy: [3, 100],
  fog: [45, 100],
  drizzle: [51, 60],
  rain: [63, 90],
  storm: [95, 100],
}

interface View {
  screen: keyof typeof SCREENS
  theme: 'dark' | 'light'
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** The views asked for: `--phone` is the phone in both themes. */
function getViews(): View[] {
  const { phone, desktop, dark, light } = options
  const screens = (['desktop', 'phone'] as const).filter(
    (screen) => options[screen] ?? !(phone ?? desktop)
  )
  const themes = (['dark', 'light'] as const).filter(
    (theme) => options[theme] ?? !(dark ?? light)
  )
  return themes.flatMap((theme) => screens.map((screen) => ({ screen, theme })))
}

// ── The site ─────────────────────────────────────────────────────────────────

const answers = (url: string) =>
  fetch(url).then(
    (response) => response.ok,
    () => false
  )

/** What the dev server reads once, at its start: a new icon in one of these stays
    blank until it starts again. */
const READ_ONCE = [
  '*.config.{ts,mjs}',
  'plugins/**/*.ts',
  'src/config.ts',
  'src/data/*.json',
  'src/components/widgets/pillIcons.ts',
  'src/utils/weather.ts',
]

/** The dev server that is running, or a new one, which is left running. */
async function getDevServer(): Promise<string> {
  const read = () => {
    try {
      return JSON.parse(readFileSync('.astro/dev.json', 'utf8')) as {
        url: string
        background: boolean
        startedAt: string
      }
    } catch {
      return null
    }
  }
  const astroDev = (...args: string[]) =>
    execFileSync('pnpm', ['exec', 'astro', 'dev', ...args], { stdio: 'ignore' })

  const running = read()
  if (running && (await answers(running.url))) {
    const start = Date.parse(running.startedAt)
    const changed = globSync(READ_ONCE).filter(
      (path) => statSync(path).mtimeMs > start
    )
    if (!changed.length) return running.url
    if (!running.background) {
      console.error(
        `Restart your dev server to see all of ${changed.join(', ')}`
      )
      return running.url
    }
    astroDev('stop')
  }
  astroDev('--background')
  const started = read()
  if (!started) fail('The dev server did not start: pnpm exec astro dev logs')
  return started.url
}

async function serveBuild() {
  try {
    execFileSync('pnpm', ['build'], { encoding: 'utf8', stdio: 'pipe' })
  } catch (error) {
    fail((error as { stdout: string }).stdout)
  }
  const url = `http://127.0.0.1:${BUILT_PORT}`
  const server = spawn(
    'node_modules/.bin/astro',
    [
      ...['preview', '--host', '127.0.0.1', '--ignore-lock'],
      ...['--port', String(BUILT_PORT)],
    ],
    { stdio: 'ignore' }
  )
  for (let i = 0; i < 100 && !(await answers(url)); i++) await sleep(100)
  return { url, stop: () => server.kill() }
}

// ── The visit ────────────────────────────────────────────────────────────────

/** Weather and music as asked for, and nothing else from outside. */
async function makeUp(page: Page, site: string, now: Date) {
  const [code, cover] = WEATHER[options.weather]!
  const hour = (now.getUTCHours() + 5.5 + now.getUTCMinutes() / 60) % 24
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith('https://api.open-meteo.com/'))
      return route.fulfill({
        json: {
          current: {
            temperature_2m: 27,
            weather_code: code,
            is_day: hour > 6.5 && hour < 18.5 ? 1 : 0,
            cloud_cover: cover,
          },
        },
      })
    if (url.startsWith('https://api.listenbrainz.org/')) {
      const listen = {
        listened_at: Math.floor(now.getTime() / 1000) - 2 * 60 * 60,
        track_metadata: {
          track_name: 'A Sky Full of Stars',
          artist_name: 'Coldplay',
        },
      }
      const isEmpty = url.endsWith('/playing-now') && !options.playing
      return route.fulfill({
        json: { payload: { listens: isEmpty ? [] : [listen] } },
      })
    }
    return url.startsWith(`${site}/`) && !url.startsWith(`${site}/api/`)
      ? route.continue()
      : route.abort()
  })
}

async function open(browser: Browser, site: string, { screen, theme }: View) {
  const context = await browser.newContext({
    viewport: SCREENS[screen],
    colorScheme: theme,
    reducedMotion: options.still ? 'reduce' : 'no-preference',
    deviceScaleFactor: options.zoom ? 3 : getViews().length > 1 ? 1 : 2,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))

  // On the document itself, which keeps it through navigations and reloads.
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('astro-dev-toolbar { display: none }')
    document.adoptedStyleSheets.push(sheet)
  })

  let now = new Date()
  if (options.at) {
    const day =
      options.on ??
      now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    now = new Date(`${day}T${options.at.padStart(5, '0')}:00+05:30`)
    await page.clock.setFixedTime(now)
  }
  if (!options.live) await makeUp(page, site, now)

  const path = `/${positionals[0] ?? ''}`.replace(/^\/+/, '/')
  const response = await page.goto(site + path)
  if (!response?.ok()) fail(`${path} answered ${response?.status()}`)
  await page.waitForTimeout(Number(options.wait))
  return { page, errors }
}

/** Runs the code given with `--do`, and lets what it set off finish. */
async function act(page: Page) {
  if (!options.do) return
  const before = page.url()
  const run = new Function('page', `return (async () => { ${options.do} })()`)
  try {
    await (run as (page: Page) => Promise<void>)(page)
  } catch (error) {
    fail(`--do failed: ${stripVTControlCharacters((error as Error).message)}`)
  }
  await page.waitForTimeout(REACTION_MS)
  if (page.url() !== before) await page.waitForTimeout(Number(options.wait))
}

/** Where `--zoom` points, on the whole page. */
async function getCloseUp(page: Page) {
  if (!options.zoom) return undefined
  const box = await page
    .locator(options.zoom)
    .first()
    .boundingBox({ timeout: 3000 })
    .catch(() => null)
  if (!box) fail(`Nothing to see at ${options.zoom}`)
  const scroll = await page.evaluate(() => [scrollX, scrollY] as const)
  const x = Math.max(0, box.x + scroll[0] - MARGIN)
  const y = Math.max(0, box.y + scroll[1] - MARGIN)
  return {
    x,
    y,
    width: box.x + scroll[0] + box.width + MARGIN - x,
    height: box.y + scroll[1] + box.height + MARGIN - y,
  }
}

// ── The picture ──────────────────────────────────────────────────────────────

/** Lays rows of pictures out on one sheet. */
async function saveSheet(rows: Buffer[][], name: string) {
  const GAP = 12
  let width = 0
  let top = 0
  const placed: { input: Buffer; left: number; top: number }[] = []
  for (const row of rows) {
    let left = 0
    let tallest = 0
    for (const input of row) {
      const size = await sharp(input).metadata()
      placed.push({ input, left, top })
      left += size.width + GAP
      tallest = Math.max(tallest, size.height)
    }
    width = Math.max(width, left - GAP)
    top += tallest + GAP
  }
  const sheet = await sharp({
    create: { width, height: top - GAP, channels: 3, background: '#888' },
  })
    .composite(placed)
    .png()
    .toBuffer()
  mkdirSync(OUTPUT, { recursive: true })
  const path = `${OUTPUT}/${name}.png`
  await sharp(sheet)
    .resize({
      ...{ width: LONGEST_SIDE, height: LONGEST_SIDE },
      ...{ fit: 'inside', withoutEnlargement: true },
    })
    .toFile(path)
  return path
}

const inRows = <T>(items: T[], columns: number) =>
  Array.from({ length: Math.ceil(items.length / columns) }, (_, row) =>
    items.slice(row * columns, (row + 1) * columns)
  )

/** The page as it stands, or the close-up of it, in one or more columns. */
async function shoot(page: Page): Promise<Buffer[]> {
  if (!options.zoom) return [await page.screenshot()]
  // Pictures below the fold wait for someone to scroll there.
  await page.evaluate(async () => {
    const images = [...document.querySelectorAll('img')]
    for (const image of images) image.loading = 'eager'
    await Promise.all(images.map((image) => image.decode().catch(() => null)))
  })
  const clip = (await getCloseUp(page))!
  if (clip.height <= TALLEST)
    return [await page.screenshot({ clip, fullPage: true })]
  const columns: Buffer[] = []
  for (let y = 0; y < clip.height; y += TALLEST) {
    const height = Math.min(TALLEST, clip.height - y)
    columns.push(
      await page.screenshot({
        clip: { ...clip, y: clip.y + y, height },
        fullPage: true,
        scale: 'css',
      })
    )
  }
  return columns
}

async function photograph(browser: Browser, site: string, name: string) {
  const views = getViews()
  const shots = await Promise.all(
    views.map(async (view) => {
      const { page, errors } = await open(browser, site, view)
      await act(page)
      return { columns: await shoot(page), errors }
    })
  )
  // A row for each theme, unless a long page needs one for each view.
  const isLong = shots.some(({ columns }) => columns.length > 1)
  const rows = isLong
    ? shots.map(({ columns }) => columns)
    : inRows(
        shots.flatMap(({ columns }) => columns),
        new Set(views.map(({ screen }) => screen)).size
      )
  const path = await saveSheet(rows, name)
  console.log(
    `${path}  ${views.map((v) => `${v.screen} ${v.theme}`).join(', ')}`
  )
  return shots.flatMap(({ errors }) => errors)
}

/** Films one view, and picks moments from it at even intervals. */
async function film(browser: Browser, site: string, name: string) {
  const [view] = getViews()
  const seconds = Number(options.film)
  const { page, errors } = await open(browser, site, view!)
  const clip = await getCloseUp(page)
  const { width, height } = SCREENS[view!.screen]
  const frames: { data: Buffer; at: number }[] = []
  const start = Date.now()
  mkdirSync(OUTPUT, { recursive: true })
  await page.screencast.start({
    path: `${OUTPUT}/${name}.webm`,
    size: { width, height },
    onFrame: ({ data }) => {
      frames.push({ data, at: Date.now() - start })
    },
  })
  await Promise.all([act(page), sleep(seconds * 1000)])
  await page.screencast.stop()
  if (!frames.length) fail('Nothing was filmed')

  const moments = Array.from({ length: FILM_FRAMES }, (_, i) => {
    const at = (i / (FILM_FRAMES - 1)) * seconds * 1000
    // Frames only come when something changes: the last one still holds.
    return frames.findLast((frame) => frame.at <= at) ?? frames[0]!
  })
  const area = clip && {
    left: Math.floor(clip.x),
    top: Math.floor(clip.y),
    width: Math.floor(Math.min(clip.width, width - clip.x)),
    height: Math.floor(Math.min(clip.height, height - clip.y)),
  }
  if (area && area.height <= 0) fail(`--film sees the top of the page only`)
  const pictures = await Promise.all(
    moments.map(({ data }) =>
      (area ? sharp(data).extract(area) : sharp(data)).png().toBuffer()
    )
  )
  const path = await saveSheet(
    inRows(pictures, view!.screen === 'phone' && !clip ? 6 : 3),
    name
  )
  console.log(
    `${path}  ${FILM_FRAMES} moments in ${seconds}s, row by row (${view!.screen} ${view!.theme})`
  )
  console.log(`${OUTPUT}/${name}.webm  the same as a video, for people`)
  return errors
}

if (options.help) {
  console.log(HELP)
  process.exit()
}
if (!WEATHER[options.weather])
  fail(`--weather is one of ${Object.keys(WEATHER).join(', ')}`)
if (options.at && !/^\d{1,2}:\d{2}$/.test(options.at))
  fail('--at is a time such as 18:20')
if (options.on && !(options.at && /^\d{4}-\d{2}-\d{2}$/.test(options.on)))
  fail('--on is a day such as 2027-01-01, and needs --at')

/** Named after everything asked for, so that looks can be compared. */
const name =
  process.argv
    .slice(2)
    .join(' ')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100) || 'home'
// A look that fails must not leave the last one lying there to be believed.
for (const type of ['png', 'webm'])
  rmSync(`${OUTPUT}/${name}.${type}`, { force: true })

const browser = await chromium.launch({ channel: 'chromium' }).catch(() => {
  return fail(
    'Chromium is missing: pnpm exec playwright install --no-shell chromium'
  )
})
const built = options.built ? await serveBuild() : null
const site = built?.url ?? (await getDevServer())
try {
  const take = options.film ? film : photograph
  const errors = await take(browser, site, name)
  if (errors.length) {
    console.error(`The page has errors:\n${[...new Set(errors)].join('\n')}`)
    process.exitCode = 1
  }
} finally {
  await browser.close()
  built?.stop()
}
