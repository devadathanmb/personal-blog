// Shows what a change looks like, in a picture:
//
//   pnpm look                       the homepage: desktop and phone, dark and light
//   pnpm look /now/ --phone --dark  just one of the four
//   pnpm look --help                the hour, the weather, a song, close-ups, motion
//
// It shows the site as it ships: built when something changed, and read from disk.
// The dev server can differ from that. Weather, music and the like are made up, so
// that two looks differ only by the code.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  globSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs, stripVTControlCharacters } from 'node:util'

import { chromium } from '@playwright/test'
import sharp from 'sharp'

import { build, takeTurn } from './build.mjs'

import type { Browser, Page, Route } from '@playwright/test'

const HELP = `pnpm look [path] [options]

What to look at (default: / on desktop and phone, in dark and light)
  --phone, --desktop, --dark, --light   only these
  --width <px>        a window this wide instead; repeat it to compare several
  --zoom <selector>   only this part of the page, enlarged, wherever it is;
                      \`--zoom body\` is the whole page, in as many pictures as it takes
  A path such as /now/ is this code, drafts included. A whole address, such as
  https://devadathanmb.in/now/, is what is online.

What is going on
  --at <time>         the hour in Kerala, 18:20, or a day too, 2027-01-01T00:03
  --weather <kind>    clear (default), partly, cloudy, fog, drizzle, rain, storm;
                      or how the last twelve hours went: rain,cloudy,clear
  --playing           a song is playing
  --song <song>       another one than the long one it makes up: "Title | Artist"
  --still             the visitor prefers reduced motion
  --live              real weather, music and activity instead of made-up ones

What happens
  --do <code>         Playwright code to run first, with \`page\` at hand:
                      --desktop --do "await page.hover('.main-nav a')"
  --film <seconds>    twelve moments and a video of what happens during --do, or
                      without it of the page arriving. For how it moves: too
                      small for details, unless you --zoom

Prints where the pictures are. Fails if the page has errors, misses a file or is
wider than its window.`

/** As long as many real ones, so that what only fits a short one shows. */
const SONG =
  'Angu Vaana Konilu (From "ARM") | Dhibu Ninan Thomas, Vaikom Vijayalakshmi, & Manu Manjith'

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
        width: { type: 'string', multiple: true },
        zoom: { type: 'string' },
        at: { type: 'string' },
        weather: { type: 'string', default: 'clear' },
        playing: { type: 'boolean', default: false },
        song: { type: 'string', default: SONG },
        still: { type: 'boolean' },
        live: { type: 'boolean' },
        do: { type: 'string' },
        film: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch (error) {
    return fail(`${(error as Error).message}\nSee pnpm look --help`)
  }
}
const { positionals, values: options } = readArgs()

const ONLINE = 'https://devadathanmb.in'
/** Nothing listens here: every answer comes from `answer`. */
const HERE = 'http://look.localhost'
const OUTPUT = 'test-results/look'
/** Built sites, each named after what it was built from. */
const SITES = 'node_modules/.astro/look'
const SOURCES = [
  ...['src', 'public', 'plugins', 'patches', '*.config.*'],
  ...['package.json', 'pnpm-lock.yaml', 'tsconfig.json'],
]
const SCREENS = { desktop: 1280, phone: 390 }
const HEIGHT = 800
/** Space around a close-up, in CSS pixels: glows and notes reach past their box. */
const MARGIN = 48
/** Longer pictures than this are cut into columns, side by side. */
const TALLEST = 1600
/** Agents see pictures at about this size, so more would be thrown away. */
const LONGEST_SIDE = 2000
const GAP = 12
const FILM_FRAMES = 12
/** Enough for a hover to fade in, or for a click to lead somewhere. */
const REACTION_MS = 600
/** How long nothing may move before a page counts as settled. Clouds and stars,
    which nobody can ask, come out in that time. */
const STILL_MS = 1000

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
  screen: string
  width: number
  theme: 'dark' | 'light'
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** The views asked for: `--phone` is the phone in both themes. */
function getViews(): View[] {
  const { phone, desktop, dark, light } = options
  const screens = options.width
    ? options.width.map((width) => [`${width}px`, Number(width)] as const)
    : (['desktop', 'phone'] as const)
        .filter((screen) => options[screen] ?? !(phone ?? desktop))
        .map((screen) => [screen, SCREENS[screen]] as const)
  const themes = (['dark', 'light'] as const).filter(
    (theme) => options[theme] ?? !(dark ?? light)
  )
  return themes.flatMap((theme) =>
    screens.map(([screen, width]) => ({ screen, width, theme }))
  )
}

// ── The site ─────────────────────────────────────────────────────────────────

const madeAt = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0

/** The folder with the site as the code is now. It never changes once it is there,
    as another look may still be at it. */
function getSite(): string {
  const files = execFileSync(
    'git',
    ['ls-files', '-coz', '--exclude-standard', '--', ...SOURCES],
    { encoding: 'utf8' }
  )
  const hash = createHash('sha1')
  for (const file of files.split('\0')) hash.update(`${file} ${madeAt(file)}\n`)
  const site = `${SITES}/${hash.digest('hex').slice(0, 12)}`

  const endTurn = takeTurn()
  if (!existsSync(site)) {
    process.env.DRAFTS = 'true'
    try {
      build(`${site}.new`, { encoding: 'utf8', stdio: 'pipe' })
    } catch (error) {
      const { stdout, stderr } = error as { stdout: string; stderr: string }
      const lines = stripVTControlCharacters(stdout + stderr).split('\n')
      const from = lines.findIndex((line) => /error/i.test(line))
      fail(`The build failed:\n${lines.slice(from, from + 15).join('\n')}`)
    }
    renameSync(`${site}.new`, site)
    const sites = globSync(`${SITES}/*`)
    for (const old of sites.sort((a, b) => madeAt(b) - madeAt(a)).slice(3))
      rmSync(old, { recursive: true })
  }
  endTurn()
  return site
}

const isFile = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.isFile()

/** What the page is told about the world. */
function makeUp(url: string, now: Date): unknown {
  const ago = (hours: number) => Math.floor(now.getTime() / 1000) - hours * 3600
  if (url.startsWith('https://api.open-meteo.com/')) {
    const spells = options.weather.split(',').map((kind) => WEATHER[kind]!)
    const [code, cover] = spells.at(-1)!
    const hours = Array.from({ length: 13 }, (_, i) => {
      const spell = spells[Math.floor((i / 13) * spells.length)]!
      return { time: now.getTime() / 1000 - (12 - i) * 3600, spell }
    })
    const hour = (now.getUTCHours() + 5.5 + now.getUTCMinutes() / 60) % 24
    return {
      current: {
        temperature_2m: 27,
        weather_code: code,
        is_day: hour > 6.5 && hour < 18.5 ? 1 : 0,
        cloud_cover: cover,
      },
      hourly: {
        time: hours.map(({ time }) => time),
        // From a cool start up to now.
        temperature_2m: hours.map((_, i) => 21 + i / 2),
        weather_code: hours.map(({ spell }) => spell[0]),
        cloud_cover: hours.map(({ spell }) => spell[1]),
      },
    }
  }
  if (url.startsWith('https://api.listenbrainz.org/')) {
    // Titles of videos are full of these.
    const end = options.song.lastIndexOf(' | ')
    const listen = {
      listened_at: ago(2),
      track_metadata: {
        track_name: options.song.slice(0, end),
        artist_name: options.song.slice(end + 3),
      },
    }
    const isEmpty = url.endsWith('/playing-now') && !options.playing
    return { payload: { listens: isEmpty ? [] : [listen] } }
  }
  if (url.startsWith('https://api.github.com/'))
    return [
      {
        type: 'PullRequestEvent',
        created_at: new Date(ago(5) * 1000).toISOString(),
        repo: { name: 'lin-stephanie/astro-antfustyle-theme' },
        payload: { action: 'reopened', number: 1 },
      },
    ]
  if (url === `${HERE}/api/watching`)
    return {
      latest: {
        title: 'The Lord of the Rings: The Fellowship of the Ring',
        subtitle: 'S01E10',
        watchedAt: ago(70),
      },
      current: null,
    }
  return undefined
}

/** Answers for the site from its folder, and for everyone else by making it up. */
async function answer(route: Route, site: string, now: Date, errors: string[]) {
  const url = route.request().url()
  const { origin, pathname } = new URL(url)
  const isApi = pathname.startsWith('/api/')
  if (origin === HERE && !isApi) {
    const path = join(site, decodeURIComponent(pathname))
    const file = [path, join(path, 'index.html')].find(isFile)
    if (file) return route.fulfill({ path: file })
    if (!route.request().isNavigationRequest())
      errors.push(`${pathname} is missing`)
    return route.fulfill({ status: 404, path: `${site}/404.html` })
  }
  if (options.live) {
    if (origin !== HERE) return route.continue()
    return route.fulfill({
      response: await route.fetch({ url: ONLINE + pathname }),
    })
  }
  const json = makeUp(url, now)
  if (json) return route.fulfill({ json })
  unanswered.add(origin === HERE ? pathname : origin)
  return route.abort()
}
/** Who was asked something that nobody made up an answer for. */
const unanswered = new Set<string>()

// ── The visit ────────────────────────────────────────────────────────────────

/** A window for one view, with nothing in it yet. */
async function open(browser: Browser, { width, theme }: View) {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    colorScheme: theme,
    reducedMotion: options.still ? 'reduce' : 'no-preference',
    deviceScaleFactor: options.zoom ? 3 : getViews().length > 1 ? 1 : 2,
  })
  // A selector that finds nothing in `--do` should say so soon.
  context.setDefaultTimeout(5000)
  context.setDefaultNavigationTimeout(30_000)
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))

  let now = new Date()
  if (options.at) {
    const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const [time, day = today] = options.at.split('T').reverse()
    now = new Date(`${day}T${time!.padStart(5, '0')}:00+05:30`)
    await page.clock.setFixedTime(now)
  }
  // The logo takes five seconds to write itself. Only a film waits for that.
  if (!options.film)
    await page.addInitScript(() => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(
        '.logo-svg > g { display: none } .logo-fill { opacity: 1 !important; mask: none !important }'
      )
      document.adoptedStyleSheets.push(sheet)
    })
  if (site)
    await context.route('**/*', (route) => answer(route, site, now, errors))
  return { page, errors }
}

/** Whether something is still on its way: a font, the arriving sky or a fade. Not
    the notes, which rise for as long as a song plays. */
const isMoving = () =>
  document.fonts.status !== 'loaded' ||
  !!document.querySelector('[data-scrubbing]') ||
  document.getAnimations().some(({ playState, effect }) => {
    const { target } = effect as KeyframeEffect
    return (
      playState === 'running' &&
      Number.isFinite(effect?.getComputedTiming().endTime) &&
      !target?.closest('music-icon')
    )
  })

/** Waits until the page holds still, apart from what never ends. */
async function settle(page: Page) {
  const timeout = 15_000
  const start = Date.now()
  await page.waitForLoadState('networkidle', { timeout }).catch(() => {
    // Some real services take longer. The rest of the page is worth a look.
  })
  let since = Date.now()
  while (Date.now() - since < STILL_MS && Date.now() - start < timeout) {
    await sleep(100)
    // Nobody can be asked while one page makes way for the next.
    if (await page.evaluate(isMoving).catch(() => true)) since = Date.now()
  }
}

async function visit(page: Page) {
  const response = await page.goto(address)
  if (!response?.ok()) fail(`${address} answered ${response?.status()}`)
  await settle(page)
}

/** Runs the code given with `--do`, and lets what it set off finish. */
async function act(page: Page, { screen }: View) {
  if (!options.do) return
  const before = page.url()
  const run = new Function('page', `return (async () => { ${options.do} })()`)
  try {
    await (run as (page: Page) => Promise<void>)(page)
  } catch (error) {
    const message = stripVTControlCharacters((error as Error).message)
    // Playwright adds every try to a long log.
    const reason = message.split('\n').slice(0, 6).join('\n')
    fail(`--do failed on ${screen}: ${reason}`)
  }
  await page.waitForTimeout(REACTION_MS)
  if (page.url() !== before) await settle(page)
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

/** As many columns to a sheet as fit without making them smaller. */
async function inSheets(columns: Buffer[]) {
  const { width } = await sharp(columns[0]).metadata()
  const most = Math.floor((LONGEST_SIDE + GAP) / (width + GAP))
  return inRows(columns, Math.max(1, most))
}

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

async function photograph(browser: Browser, name: string) {
  const views = getViews()
  const shots = await Promise.all(
    views.map(async (view) => {
      const { page, errors } = await open(browser, view)
      await visit(page)
      await act(page, view)
      const { spill, height } = await page.evaluate(() => {
        const { scrollWidth, scrollHeight } = document.documentElement
        return { spill: scrollWidth - innerWidth, height: scrollHeight }
      })
      if (spill > 0)
        errors.push(`${spill}px wider than its window: ${view.screen}`)
      return { view, columns: await shoot(page), errors, height }
    })
  )
  const label = ({ screen, theme }: View) => `${screen} ${theme}`
  if (shots.some(({ columns }) => columns.length > 1)) {
    let count = 0
    for (const { view, columns } of shots) {
      const sheets = await inSheets(columns)
      for (const [i, sheet] of sheets.entries()) {
        const path = await saveSheet([sheet], `${name}-${++count}`)
        console.log(`${path}  ${label(view)}, ${i + 1} of ${sheets.length}`)
      }
    }
  } else {
    // A row for each theme.
    const rows = inRows(
      shots.flatMap(({ columns }) => columns),
      new Set(views.map(({ screen }) => screen)).size
    )
    const path = await saveSheet(rows, name)
    console.log(`${path}  ${views.map(label).join(', ')}`)
    const height = Math.max(...shots.map(({ height }) => height))
    if (!options.zoom && height > HEIGHT * 1.5)
      console.log(
        `That is ${HEIGHT}px of a page up to ${height}px long: --zoom shows the rest`
      )
  }
  return shots.flatMap(({ errors }) => errors)
}

/** Films one view, and picks moments from it at even intervals. */
async function film(browser: Browser, name: string) {
  const [view] = getViews()
  const seconds = Number(options.film)
  const { page, errors } = await open(browser, view!)
  const [width, height] = [view!.width, HEIGHT]
  if (options.do) await visit(page)
  // Before --do, which may lead to another page.
  let clip = options.do && (await getCloseUp(page))
  const frames: { data: Buffer; at: number }[] = []
  const start = Date.now()
  await page.screencast.start({
    path: `${OUTPUT}/${name}.webm`,
    size: { width, height },
    onFrame: ({ data }) => {
      frames.push({ data, at: Date.now() - start })
    },
  })
  await Promise.all([
    options.do ? act(page, view!) : visit(page),
    sleep(seconds * 1000),
  ])
  await page.screencast.stop()
  clip ||= await getCloseUp(page)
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
    inRows(pictures, width < 500 && !clip ? 6 : 3),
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
if (options.weather.split(',').some((kind) => !WEATHER[kind]))
  fail(`--weather is one of ${Object.keys(WEATHER).join(', ')}`)
if (options.at && !/^(\d{4}-\d\d-\d\dT)?\d{1,2}:\d\d$/.test(options.at))
  fail('--at is a time such as 18:20 or 2027-01-01T18:20')
if (options.width?.some((width) => !(Number(width) >= 200)))
  fail('--width is a number of pixels, such as 700')
if (!options.song.includes(' | ')) fail('--song is "Title | Artist"')
/** Named after everything asked for, so that looks can be compared. */
const asked = process.argv.slice(2).join(' ')
const slug = asked.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'home'
const name =
  slug.length > 60
    ? `${slug.slice(0, 60)}-${createHash('sha1').update(asked).digest('hex').slice(0, 6)}`
    : slug
// A look that fails must not leave the last one lying there to be believed.
for (const path of globSync(
  `${OUTPUT}/${name}{,-[0-9],-[0-9][0-9]}.{png,webm}`
))
  rmSync(path)

mkdirSync(OUTPUT, { recursive: true })
const isOnline = /^https?:/.test(positionals[0] ?? '')
const site = isOnline ? null : getSite()
const address = isOnline
  ? positionals[0]!
  : `${HERE}/${positionals[0] ?? ''}`.replace(/([^:])\/+/g, '$1/')
const browser = await chromium.launch({ channel: 'chromium' }).catch(() => {
  return fail(
    'Chromium is missing: pnpm exec playwright install --no-shell chromium'
  )
})
try {
  const take = options.film ? film : photograph
  const errors = await take(browser, name)
  if (unanswered.size)
    console.log(
      `Not answered, as scripts/look.ts makes nothing up for it: ${[...unanswered].join(', ')}`
    )
  if (errors.length) {
    console.error(`The page has errors:\n${[...new Set(errors)].join('\n')}`)
    process.exitCode = 1
  }
} finally {
  await browser.close()
}
