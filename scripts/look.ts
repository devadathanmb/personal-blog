// Shows what a change looks like, in a picture:
//
//   pnpm look                       the homepage: desktop and phone, dark and light
//   pnpm look /now/ --phone --dark  just one of the four
//   pnpm look --before HEAD         as it was, beside how it is now
//   pnpm look --help                ideas side by side, the weather, close-ups, motion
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
  symlinkSync,
  utimesSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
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
  --everywhere        every page, to find the ones that no longer look as they did
                      in the last commit, or the one named with --before
  A path such as /now/ is this code, drafts included. A whole address, such as
  https://devadathanmb.in/now/, is what is online.

Side by side, in the same picture or film
  --before <commit>   the page as it was then, next to how it is now
  --css <rules>       the page with these rules added, next to how it is now;
                      repeat it to choose between several before you build one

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
                      without it of the page arriving. With --zoom, of what goes on
                      in that part once the page is there, large enough for details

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
        everywhere: { type: 'boolean' },
        before: { type: 'string' },
        css: { type: 'string', multiple: true, default: [] },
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

/** One of the things to put side by side. */
interface Side {
  label: string
  /** The folder it is read from, or null for what is online. */
  site: string | null
  css?: string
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

const changedAt = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0

/** Builds a site once, and returns its folder. It never changes once it is there, as
    another look may still be at it. */
function getSite(name: string, prepare = () => ({ cwd: '.' })): string {
  const site = resolve(SITES, name)
  const endTurn = takeTurn()
  if (!existsSync(site)) {
    process.env.DRAFTS = 'true'
    // The footer shows it, and two commits would differ on every page.
    process.env.PUBLIC_GIT_SHA = 'c0ffee5'
    try {
      build(`${site}.new`, { ...prepare(), encoding: 'utf8', stdio: 'pipe' })
    } catch (error) {
      const { stdout, stderr, message } = error as Record<string, string>
      const output = stdout === undefined ? message! : stdout + stderr
      const lines = stripVTControlCharacters(output).split('\n')
      const from = lines.findIndex((line) => /error/i.test(line))
      fail(`The build failed:\n${lines.slice(from, from + 15).join('\n')}`)
    }
    renameSync(`${site}.new`, site)
  }
  // The ones used last stay, and this one is needed until the pictures are taken.
  utimesSync(site, new Date(), new Date())
  const sites = globSync(`${SITES}/*`)
  for (const old of sites.sort((a, b) => changedAt(b) - changedAt(a)).slice(4))
    rmSync(old, { recursive: true })
  endTurn()
  return site
}

/** The site as the code is now. */
function getSiteNow(): string {
  const files = execFileSync(
    'git',
    ['ls-files', '-coz', '--exclude-standard', '--', ...SOURCES],
    { encoding: 'utf8' }
  )
  const hash = createHash('sha1')
  for (const file of files.split('\0'))
    hash.update(`${file} ${changedAt(file)}\n`)
  return getSite(hash.digest('hex').slice(0, 12))
}

/** The site as it was at a commit, with the packages it had. */
function getSiteAt(commit: string): string {
  const git = (...args: string[]) =>
    execFileSync('git', args, { maxBuffer: 2 ** 30, stdio: 'pipe' })
  let sha: string
  try {
    sha = git('rev-parse', '--verify', `${commit}^{commit}`).toString().trim()
  } catch {
    return fail(`There is no commit ${commit}`)
  }
  return getSite(`at-${sha.slice(0, 12)}`, () => {
    // Not below node_modules: UnoCSS and Vite leave out whatever is there.
    const cwd = resolve(`.astro/look-${process.pid}`)
    process.on('exit', () => rmSync(cwd, { recursive: true, force: true }))
    mkdirSync(cwd, { recursive: true })
    execFileSync('tar', ['-x', '-C', cwd], { input: git('archive', sha) })
    execFileSync(
      'pnpm',
      ['install', '--prefer-offline', '--frozen-lockfile', '--ignore-scripts'],
      { cwd, stdio: 'pipe' }
    )
    // The pictures are resized already.
    symlinkSync(resolve('node_modules/.astro'), `${cwd}/node_modules/.astro`)
    return { cwd }
  })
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
async function answer(route: Route, site: string, errors: string[]) {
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

/** What time it is, for every page alike. */
function getNow() {
  const now = new Date()
  if (!options.at) return now
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const [time, day = today] = options.at.split('T').reverse()
  return new Date(`${day}T${time!.padStart(5, '0')}:00+05:30`)
}

/** A window for one view, with nothing in it yet. */
async function open(
  browser: Browser,
  { width, theme }: View,
  { site, css }: Side
) {
  const isStill = options.still || options.everywhere
  const isOne = getViews().length === 1 && sides.length === 1
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    colorScheme: theme,
    reducedMotion: isStill ? 'reduce' : 'no-preference',
    deviceScaleFactor: options.zoom ? 3 : isOne ? 2 : 1,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))

  if (options.at || options.everywhere) await page.clock.setFixedTime(now)
  if (options.everywhere)
    // The same stars and clouds each time.
    await page.addInitScript(() => {
      let seed = 7
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    })
  if (css)
    await page.addInitScript((css) => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
      // They win over every rule of the site, or an idea could seem to do nothing.
      // Not with !important, which would stop animations. Only variables need it, as
      // the sky writes its own on the page.
      const win = (rules: CSSRuleList) => {
        for (const rule of rules) {
          if (rule instanceof CSSStyleRule) {
            rule.selectorText = rule.selectorText
              .split(/,(?![^(]*\))/)
              .map((one) => one.replace(/(::[^:]+)?$/, ':not(#_#_)$1'))
              .join()
            for (const name of [...rule.style])
              if (name.startsWith('--')) {
                const value = rule.style.getPropertyValue(name)
                rule.style.setProperty(name, value, 'important')
              }
          } else if ('cssRules' in rule && !(rule instanceof CSSKeyframesRule))
            win(rule.cssRules as CSSRuleList)
        }
      }
      win(sheet.cssRules)
      document.adoptedStyleSheets.push(sheet)
    }, css)
  // The logo takes five seconds to write itself. Only a film waits for that.
  if (!options.film)
    await page.addInitScript(() => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(
        '.logo-svg > g { display: none } .logo-fill { opacity: 1 !important; mask: none !important }'
      )
      document.adoptedStyleSheets.push(sheet)
    })
  if (site) await context.route('**/*', (route) => answer(route, site, errors))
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
  const hold = options.everywhere ? STILL_MS / 4 : STILL_MS
  let since = Date.now()
  while (Date.now() - since < hold && Date.now() - start < timeout) {
    await sleep(100)
    // Nobody can be asked while one page makes way for the next.
    if (await page.evaluate(isMoving).catch(() => true)) since = Date.now()
  }
}

async function visit(page: Page, url = address) {
  const response = await page.goto(url)
  // The page for lost visitors answers with an error, as it should.
  if (!response?.ok() && !url.endsWith('/404.html'))
    fail(`${url} answered ${response?.status()}`)
  await settle(page)
}

/** Runs the code given with `--do`, and lets what it set off finish. */
async function act(page: Page, { screen }: View) {
  if (!options.do) return
  const before = page.url()
  const run = new Function('page', `return (async () => { ${options.do} })()`)
  // A selector that finds nothing should say so soon. Everything else may take its
  // time on a busy computer.
  page.setDefaultTimeout(5000)
  try {
    await (run as (page: Page) => Promise<void>)(page)
    page.setDefaultTimeout(30_000)
  } catch (error) {
    const message = stripVTControlCharacters((error as Error).message)
    // Playwright adds every try to a long log.
    const reason = message.split('\n').slice(0, 6).join('\n')
    fail(`--do failed on ${screen}: ${reason}`)
  }
  await page.waitForTimeout(REACTION_MS)
  if (page.url() !== before) await settle(page)
}

/** The first match of `--zoom` that shows: others can be for another screen. */
const findPart = (page: Page) =>
  page.locator(options.zoom!).filter({ visible: true }).first()

/** Where `--zoom` points, on the whole page, or undefined if it isn't on show. */
async function getCloseUp(page: Page) {
  const box = await findPart(page)
    .boundingBox({ timeout: 3000 })
    .catch(() => null)
  if (!box) return undefined
  const [left, top, end] = await page.evaluate(
    () => [scrollX, scrollY, document.documentElement.scrollHeight] as const
  )
  const x = Math.max(0, box.x + left - MARGIN)
  const y = Math.max(0, box.y + top - MARGIN)
  return {
    x,
    y,
    width: box.x + left + box.width + MARGIN - x,
    // A column of only the margin below the page can't be pictured.
    height: Math.min(end, box.y + top + box.height + MARGIN) - y,
  }
}

// ── The picture ──────────────────────────────────────────────────────────────

/** Rows of pictures on one sheet. */
async function layOut(rows: Buffer[][]): Promise<Buffer> {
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
  return sharp({
    create: { width, height: top - GAP, channels: 3, background: '#888' },
  })
    .composite(placed)
    .png()
    .toBuffer()
}

async function saveSheet(rows: Buffer[][], name: string) {
  const path = `${OUTPUT}/${name}.png`
  await sharp(await layOut(rows))
    .resize({
      ...{ width: LONGEST_SIDE, height: LONGEST_SIDE },
      ...{ fit: 'inside', withoutEnlargement: true },
    })
    .toFile(path)
  return path
}

/** A name over a picture. */
async function withLabel(picture: Buffer, label: string) {
  const { width } = await sharp(picture).metadata()
  const size = options.zoom ? 42 : 20
  const text = label.replace(/[<&]/g, (char) => `&#${char.charCodeAt(0)};`)
  const name = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${size * 1.6}">
    <rect width="100%" height="100%" fill="#ffd84d"/>
    <text x="${size / 2}" y="${size * 1.15}" font-family="sans-serif" font-size="${size}">${text}</text>
  </svg>`
  return layOut([[await sharp(Buffer.from(name)).png().toBuffer()], [picture]])
}

/** The sides of one view: a wide part above the other, a tall one beside it. */
async function compare(pictures: [label: string, picture: Buffer][]) {
  if (sides.length === 1) return pictures[0]![1]
  const { width, height } = await sharp(pictures[0]![1]).metadata()
  const named = await Promise.all(
    pictures.map(([label, picture]) => withLabel(picture, label))
  )
  return layOut(width > height ? named.map((picture) => [picture]) : [named])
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

/** Does all of it, a few at a time: more pages at once slow each other down. */
async function aFewAtATime<T, R>(items: T[], work: (item: T) => Promise<R>) {
  const results: R[] = []
  const queue = [...items.entries()]
  const worker = async () => {
    for (let next; (next = queue.shift());)
      results[next[0]] = await work(next[1])
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  return results
}

/** Pictures below the fold wait for someone to scroll there. */
const loadImages = (page: Page) =>
  page.evaluate(async () => {
    const images = [...document.querySelectorAll('img')]
    for (const image of images) image.loading = 'eager'
    await Promise.all(images.map((image) => image.decode().catch(() => null)))
  })

/** The page as it stands, or the close-up of it, in one or more columns. None if
    that part isn't on show here. */
async function shoot(page: Page): Promise<Buffer[]> {
  if (!options.zoom) return [await page.screenshot()]
  await loadImages(page)
  const clip = await getCloseUp(page)
  if (!clip) return []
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

/** What is wrong if the page can be pushed sideways. */
async function findSpill(page: Page, { screen }: View) {
  const spill = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth
  )
  const { pathname } = new URL(page.url())
  return spill > 0
    ? [`${pathname} is ${spill}px wider than its window: ${screen}`]
    : []
}

const nameOf = ({ screen, theme }: View, side?: Side) =>
  [screen, theme, sides.length > 1 && side?.label].filter(Boolean).join(' ')

async function photograph(browser: Browser, name: string) {
  const views = getViews()
  const shots = await aFewAtATime(
    views.flatMap((view) => sides.map((side) => ({ view, side }))),
    async ({ view, side }) => {
      const { page, errors } = await open(browser, view, side)
      await visit(page)
      await act(page, view)
      errors.push(...(await findSpill(page, view)))
      const height = await page.evaluate(
        () => document.documentElement.scrollHeight
      )
      const columns = await shoot(page)
      const count = columns.length ? 1 : await countMatches(page)
      await page.context().close()
      return { view, side, columns, errors, height, count }
    }
  )
  const shown = shots.filter(({ columns }) => columns.length)
  if (!shown.length) {
    const count = Math.max(...shots.map(({ count }) => count))
    fail(
      `Nothing to see at ${options.zoom}: ${count ? `all ${count} are hidden` : 'nothing matches'}`
    )
  }
  const absent = shots.filter(({ columns }) => !columns.length)
  if (absent.length)
    console.log(
      `${options.zoom} isn't on show here: ${absent.map(({ view, side }) => nameOf(view, side)).join(', ')}`
    )

  if (shown.some(({ columns }) => columns.length > 1)) {
    let count = 0
    for (const [view, shots] of Map.groupBy(shown, ({ view }) => view)) {
      const most = Math.max(...shots.map(({ columns }) => columns.length))
      // Each stretch of the page with its sides together. One can be shorter.
      const stretches = Array.from({ length: most }, (_, i) =>
        compare(
          shots
            .filter(({ columns }) => columns[i])
            .map(({ side, columns }) => [side.label, columns[i]!])
        )
      )
      const sheets = await inSheets(await Promise.all(stretches))
      for (const [i, sheet] of sheets.entries()) {
        const path = await saveSheet([sheet], `${name}-${++count}`)
        console.log(`${path}  ${nameOf(view)}, ${i + 1} of ${sheets.length}`)
      }
    }
  } else {
    // A row for each theme.
    const rows: { names: string[]; cells: Buffer[] }[] = []
    for (const shots of Map.groupBy(shown, ({ view }) => view.theme).values()) {
      const cells = [...Map.groupBy(shots, ({ view }) => view)]
      rows.push({
        names: cells.map(([view]) => nameOf(view)),
        cells: await Promise.all(
          cells.map(([, shots]) =>
            compare(shots.map(({ side, columns }) => [side.label, columns[0]!]))
          )
        ),
      })
    }
    // Several sides would get too small on one sheet.
    const sheets = sides.length > 1 ? rows.map((row) => [row]) : [rows]
    for (const [i, sheet] of sheets.entries()) {
      const path = await saveSheet(
        sheet.map(({ cells }) => cells),
        sheets.length > 1 ? `${name}-${i + 1}` : name
      )
      console.log(`${path}  ${sheet.flatMap(({ names }) => names).join(', ')}`)
    }
    const height = Math.max(...shots.map(({ height }) => height))
    if (!options.zoom && height > HEIGHT * 1.5)
      console.log(
        `That is ${HEIGHT}px of a page up to ${height}px long: --zoom shows the rest`
      )
  }
  return shots.flatMap(({ errors }) => errors)
}

const countMatches = (page: Page) => page.locator(options.zoom!).count()

// ── The film ─────────────────────────────────────────────────────────────────

/** The times the pictures of a film are from, in milliseconds. */
const getMoments = () =>
  Array.from(
    { length: FILM_FRAMES },
    (_, i) => (i / (FILM_FRAMES - 1)) * Number(options.film) * 1000
  )

/** Films the whole window while something happens in it. */
async function filmWindow(page: Page, path: string, happen: () => unknown) {
  const frames: { data: Buffer; at: number }[] = []
  const start = Date.now()
  await page.screencast.start({
    path,
    size: page.viewportSize()!,
    onFrame: ({ data }) => {
      frames.push({ data, at: Date.now() - start })
    },
  })
  await Promise.all([happen(), sleep(Number(options.film) * 1000)])
  await page.screencast.stop()
  if (!frames.length) fail('Nothing was filmed')
  // Frames only come when something changes: the last one still holds.
  return getMoments().map(
    (at) => (frames.findLast((frame) => frame.at <= at) ?? frames[0]!).data
  )
}

/** Takes the pictures of a part one by one: a film is only as sharp as the window. */
async function filmPart(page: Page, path: string, happen: () => unknown) {
  await findPart(page)
    .evaluate((el) =>
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
    )
    .catch(() => fail(`Nothing to see at ${options.zoom}`))
  await settle(page)
  const box = (await getCloseUp(page))!
  const scroll = await page.evaluate(() => scrollY)
  const y = Math.max(0, box.y - scroll)
  const { width, height } = page.viewportSize()!
  const clip = {
    ...{ x: box.x, y },
    width: Math.min(box.width, width - box.x),
    height: Math.min(box.y - scroll + box.height, height) - y,
  }
  const pictures: Buffer[] = []
  const start = Date.now()
  const takePictures = async () => {
    for (const at of getMoments()) {
      await sleep(Math.max(0, start + at - Date.now()))
      pictures.push(await page.screenshot({ clip }))
    }
  }
  await page.screencast.start({ path, size: page.viewportSize()! })
  await Promise.all([takePictures(), happen()])
  await page.screencast.stop()
  return pictures
}

/** Films one view, every side of it at once. */
async function film(browser: Browser, name: string) {
  const [view] = getViews() as [View]
  const films = await Promise.all(
    sides.map(async (side, i) => {
      const { page, errors } = await open(browser, view, side)
      const path = `${OUTPUT}/${name}${sides.length > 1 ? `-${i + 1}` : ''}.webm`
      if (options.zoom || options.do) await visit(page)
      const pictures = options.zoom
        ? await filmPart(page, path, () => act(page, view))
        : await filmWindow(page, path, () =>
            options.do ? act(page, view) : visit(page)
          )
      console.log(`${path}  ${nameOf(view, side)}, as a video, for people`)
      return { side, errors, pictures }
    })
  )
  const { width } = await sharp(films[0]!.pictures[0]).metadata()
  const columns = options.zoom
    ? Math.max(2, Math.min(6, Math.floor(LONGEST_SIDE / (width + GAP))))
    : width < 500
      ? 6
      : 3
  const sheets = await Promise.all(
    films.map(async ({ side, pictures }) => {
      const sheet = await layOut(inRows(pictures, columns))
      return sides.length > 1 ? withLabel(sheet, side.label) : sheet
    })
  )
  const path = await saveSheet(
    sheets.map((sheet) => [sheet]),
    name
  )
  console.log(
    `${path}  ${FILM_FRAMES} moments in ${options.film}s, row by row (${nameOf(view)})`
  )
  return films.flatMap(({ errors }) => errors)
}

// ── Every page ───────────────────────────────────────────────────────────────

/** Where two pictures of a page differ, from the top: nothing that can't be seen. */
async function findDifference(before: Buffer, now: Buffer) {
  const [a, b] = await Promise.all(
    [before, now].map((picture) =>
      sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    )
  )
  const rowLength = a!.info.width * 3
  const rows = Math.min(a!.info.height, b!.info.height)
  const wider = b!.info.width - a!.info.width
  const isOther = (y: number) => {
    for (let i = y * rowLength; i < (y + 1) * rowLength; i++)
      if (Math.abs(a!.data[i]! - b!.data[i]!) > 3) return true
    return false
  }
  let top = 0
  while (top < rows && !isOther(top)) top++
  const taller = b!.info.height - a!.info.height
  // Rows of another length can't be compared.
  if (wider) return { top: 0, bottom: rows, taller, wider }
  if (top === rows && !taller) return null
  let bottom = rows
  while (!taller && !isOther(bottom - 1)) bottom--
  return { top, bottom, taller, wider }
}

/** Looks at all pages on both sides, and shows those that changed. */
async function findChanges(browser: Browser, name: string) {
  const [before, now] = sides as [Side, Side]
  const pagesOf = ({ site }: Side) =>
    globSync(['**/index.html', '404.html'], { cwd: site! })
      .map((file) => `/${file.replace(/index\.html$/, '')}`)
      .sort()
  const pages = pagesOf(now)
  const earlier = pagesOf(before)
  for (const path of pages.filter((path) => !earlier.includes(path)))
    console.log(`${path} is new`)
  for (const path of earlier.filter((path) => !pages.includes(path)))
    console.log(`${path} is gone`)

  const problems: string[] = []
  const looks = await aFewAtATime(
    pages
      .filter((path) => earlier.includes(path))
      .flatMap((path) => getViews().map((view) => ({ path, view }))),
    async ({ path, view }) => {
      const shots: Buffer[] = []
      for (const side of sides) {
        const { page, errors } = await open(browser, view, side)
        await visit(page, HERE + path)
        await act(page, view)
        await loadImages(page)
        shots.push(await page.screenshot({ fullPage: true }))
        if (side === now)
          problems.push(...errors, ...(await findSpill(page, view)))
        await page.context().close()
      }
      const change = await findDifference(shots[0]!, shots[1]!)
      return { path, view, shots, change }
    }
  )
  const byPage = Map.groupBy(looks, ({ path }) => path)
  let same = 0
  for (const [path, looks] of byPage) {
    const changed = looks.filter(({ change }) => change)
    if (!changed.length) {
      same++
      continue
    }
    const cells = changed.map(async ({ view, shots, change }) => {
      const pictures = shots.map(async (shot, i) => {
        const { width, height } = await sharp(shot).metadata()
        const top = Math.max(0, Math.min(change!.top - MARGIN, height - 200))
        const end = Math.min(height, change!.bottom + MARGIN, top + HEIGHT)
        const picture = await sharp(shot)
          .extract({ left: 0, top, width, height: end - top })
          .toBuffer()
        return [`${nameOf(view)}: ${sides[i]!.label}`, picture] as const
      })
      return compare((await Promise.all(pictures)).map(([a, b]) => [a, b]))
    })
    const sheet = `${name}${path.replace(/\W+/g, '-').replace(/-$/, '') || '-home'}`
    const file = await saveSheet(
      inRows(
        await Promise.all(cells),
        new Set(getViews().map(({ screen }) => screen)).size
      ),
      sheet
    )
    const places = changed.map(({ view, change }) => {
      const { top, bottom, taller, wider } = change!
      const size = [
        taller && `${Math.abs(taller)}px ${taller > 0 ? 'taller' : 'shorter'}`,
        wider && `${Math.abs(wider)}px ${wider > 0 ? 'wider' : 'narrower'}`,
      ].filter(Boolean)
      const note = size.length ? ` (${size.join(', ')})` : ''
      return `${nameOf(view)} ${top}-${bottom}px${note}`
    })
    console.log(`${file}  ${path} differs: ${places.join(', ')}`)
  }
  console.log(
    `${same} of ${byPage.size} pages look the same as ${before.label}`
  )
  return problems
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
if (options.everywhere && (options.zoom || options.film || options.css.length))
  fail('--everywhere compares whole pages with --before, and nothing else')
/** Named after everything asked for, so that looks can be compared. */
const asked = process.argv.slice(2).join(' ')
const slug = asked.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'home'
const name =
  slug.length > 60
    ? `${slug.slice(0, 60)}-${createHash('sha1').update(asked).digest('hex').slice(0, 6)}`
    : slug
// A look that fails must not leave the last one lying there to be believed.
for (const path of globSync(
  `${OUTPUT}/${name}{,-[0-9],-[0-9][0-9]${options.everywhere ? ',-*' : ''}}.{png,webm}`
))
  rmSync(path)

mkdirSync(OUTPUT, { recursive: true })
const isOnline = /^https?:/.test(positionals[0] ?? '')
if (isOnline && (options.before || options.everywhere))
  fail('Only this code can be compared with a commit')
const now = getNow()
const site = isOnline ? null : getSiteNow()
const earlier = options.before ?? (options.everywhere ? 'HEAD' : undefined)
const sides: Side[] = [
  ...(earlier ? [{ label: earlier, site: getSiteAt(earlier) }] : []),
  { label: 'now', site },
  ...options.css.map((css) => ({ label: css, site, css })),
]
const address = isOnline
  ? positionals[0]!
  : `${HERE}/${positionals[0] ?? ''}`.replace(/([^:])\/+/g, '$1/')
const browser = await chromium.launch({ channel: 'chromium' }).catch(() => {
  return fail(
    'Chromium is missing: pnpm exec playwright install --no-shell chromium'
  )
})
try {
  const take = options.everywhere
    ? findChanges
    : options.film
      ? film
      : photograph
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
