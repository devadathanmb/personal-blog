import { expect, playSongs, setWeather, test, untilRefreshed } from './world'

import type { Song } from './world'

test('a late track response cannot replace the track after navigating back', async ({
  page,
}) => {
  const responseBody = (title: string) => ({
    payload: {
      listens: [
        { track_metadata: { track_name: title, artist_name: 'Artist' } },
      ],
    },
  })
  const firstRequest = page.waitForRequest('**/playing-now')
  let delayed = true
  const gate = Promise.withResolvers<void>()
  await page.route('**/playing-now', async (route) => {
    if (delayed) {
      delayed = false
      await gate.promise
      await route.fulfill({ json: responseBody('Old track') })
    } else {
      await route.fulfill({ json: responseBody('New track '.repeat(10)) })
    }
  })
  await page.goto('/now/', { waitUntil: 'domcontentloaded' })
  await firstRequest
  await page.locator('nav a[href="/blog/"]').first().click()
  await expect(page).toHaveURL(/\/blog\/$/)
  await page.goBack()
  const track = page.locator('#np-track')
  await expect(track).toContainText('New track')
  const received = page.waitForResponse('**/playing-now')
  gate.resolve()
  await (await received).finished()
  await expect(track).toHaveText('New track '.repeat(10))
  await expect(track).toHaveAttribute('href', /New\+track/)
})

test('the watching pill loads after coming back mid-request', async ({
  page,
}) => {
  const gate = Promise.withResolvers<void>()
  let requests = 0
  await page.route('**/api/watching', async (route) => {
    const title = `Film ${++requests}`
    if (requests === 1) await gate.promise
    await route.fulfill({
      json: {
        latest: { title, subtitle: 'Movie', watchedAt: 1_700_000_000 },
        current: null,
      },
    })
  })
  const firstRequest = page.waitForRequest('**/api/watching')
  await page.goto('/now/', { waitUntil: 'domcontentloaded' })
  await firstRequest
  await page.locator('nav a[href="/blog/"]').first().click()
  await expect(page).toHaveURL(/\/blog\/$/)
  await page.goBack()
  const title = page.locator('#simkl-title')
  // Not the second exactly: who goes back this fast may have the page ask twice.
  await expect(title).toHaveText(/Film [2-9]/)
  const received = page.waitForResponse('**/api/watching')
  gate.resolve()
  await (await received).finished()
  await expect(title).toHaveText(/Film [2-9]/)
})

test('a long title that plays shows its end, and is there in full once it is over', async ({
  page,
}) => {
  const song = {
    title: 'A long title '.repeat(8),
    artist: 'Artist',
    playing: true,
  }
  await page.clock.install()
  await playSongs(page, () => song)
  await page.goto('/now/')
  const title = page.locator('#np-track')
  await expect(title).toHaveText(song.title)
  await page.clock.runFor(1000)
  /** How far its two ends are from those of the box, when each is meant to show. */
  const gaps = await title.evaluate((link) => {
    const label = link.querySelector('span')!
    const motion = label.getAnimations()[0]!
    const box = link.getBoundingClientRect()
    motion.pause()
    const at = (time: number) => {
      motion.currentTime = time
      return label.getBoundingClientRect()
    }
    const effect = motion.effect as KeyframeEffect
    const { delay = 0, duration, endTime } = effect.getComputedTiming()
    const positions = effect
      .getKeyframes()
      .map(
        ({ computedOffset }) =>
          at(delay + computedOffset * Number(duration)).right
      )
    return [
      at(0).left - box.left,
      Math.min(...positions) - box.right,
      at(Number(endTime)).left - box.left,
    ].map(Math.round)
  })
  expect(gaps).toEqual([0, 0, 0])

  song.playing = false
  const widget = page.locator('.now-playing-widget')
  await untilRefreshed(page, () =>
    expect(widget).toContainText('ago', { timeout: 200 })
  )
  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
})

test('notes rise only while a song plays', async ({ page }) => {
  const song = { title: 'Song', artist: 'Artist', playing: true }
  await page.clock.install()
  await playSongs(page, () => song)
  await page.goto('/')
  const notes = page.locator('music-icon .stream > span')
  const music = page.locator("[data-part='music']")
  await expect(music).toContainText('Now playing')
  await page.clock.runFor(3000)
  await expect(notes.first()).toBeAttached()
  song.playing = false
  await untilRefreshed(page, () =>
    expect(music).toContainText('ago', { timeout: 200 })
  )
  // Existing notes can finish. No new ones should replace them.
  await notes.evaluateAll((nodes) =>
    nodes.forEach((node) => node.setAttribute('data-existing', ''))
  )
  await page.clock.runFor(3000)
  expect(
    await page.locator('music-icon .stream > span:not([data-existing])').count()
  ).toBe(0)
})

test('a song that arrives late moves nothing below it', async ({ page }) => {
  await playSongs(page, () => ({
    title: 'Kanninima Neele',
    artist: 'Gopi Sundar, Shreya Ghoshal, Narayanan Example',
  }))
  // Otherwise it would only begin to move.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Side by side with the weather, and below it.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const gate = Promise.withResolvers<void>()
    await page.route(
      'https://api.listenbrainz.org/**',
      async (route) => {
        await gate.promise
        await route.fallback()
      },
      { times: 2 }
    )
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    const top = () =>
      page.locator('article').evaluate((el) => el.getBoundingClientRect().top)
    const before = await top()
    gate.resolve()
    await expect(page.locator("[data-part='music']")).toBeVisible()
    expect(await top()).toBe(before)
    // Or the next page would start with this song.
    await page.evaluate(() => localStorage.clear())
  }
})

test('without a song or the weather there is no hole', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('day-arc')).toHaveAttribute('data-songless')
  const { height } = (await page.locator('day-arc .readout').boundingBox())!
  expect(height).toBeLessThan(50)
  await expect(page.locator("[data-part='weather-icon']")).toBeVisible()
})

test('a longer song makes room for itself, and is never over what is below it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1000 })
  let song: Song = { title: 'Yellow', artist: 'Coldplay' }
  // Every glide stops halfway, to be looked at.
  await page.addInitScript(() => {
    const { animate } = Element.prototype
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options)
      if (this.matches('day-arc .readout')) {
        animation.pause()
        animation.currentTime =
          Number(animation.effect!.getComputedTiming().duration) / 2
        Object.assign(window, { glide: animation })
      }
      return animation
    }
  })
  await page.clock.install()
  await playSongs(page, () => song)
  await page.goto('/')
  const row = page.locator('day-arc .readout')
  await expect(row).toContainText('Yellow')
  const getHeight = async () => (await row.boundingBox())!.height
  const finish = () =>
    page.evaluate(() => {
      const { glide } = window as unknown as { glide?: Animation }
      glide?.finish()
    })
  await finish()
  const before = await getHeight()

  song = { title: 'The next one', artist: 'Many a singer, '.repeat(9) }
  await untilRefreshed(page, () =>
    expect(row).toContainText('The next one', { timeout: 200 })
  )
  const halfway = await getHeight()
  const isOverText = await row.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el.querySelector('.song-when')!)
    const { left, top, height } = range.getBoundingClientRect()
    return el.contains(document.elementFromPoint(left + 20, top + height / 2))
  })
  await finish()
  const after = await getHeight()
  expect(after).toBeGreaterThan(before + 20)
  expect(halfway).toBeGreaterThan(before)
  expect(halfway).toBeLessThan(after)
  expect(isOverText).toBe(false)
})

const TWELVE = [
  ...['One', 'Two', 'Three', 'Four', 'Five', 'Six'],
  ...['Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'],
]
/** Names of every shape: they come from YouTube and phones as they are. Some are shown
    without what an upload added to them. */
const SONGS: [title: string, artist: string, shown?: [string, string]][] = [
  ['Kanninima Neele', 'Gopi Sundar, Shreya Ghoshal, Narayanan Example'],
  ['Yellow', 'Coldplay'],
  ['7', 'U2'],
  ['Theerame', 'Sushin Shyam, K. S. Chithra, & Sooraj Santhosh'],
  [
    'Minungum Minnaminunge (Duet Version)',
    'Jim, Biby, Eldhose, Justin, M.G. Sreekumar, & Sreya Jayadeep',
  ],
  [
    'Angu Vaana Konilu (From "ARM")',
    'Dhibu Ninan Thomas, Vaikom Vijayalakshmi, & Manu Manjith',
  ],
  [
    'Kanninima Neele - Official Video Song | Film Name | Actor One, Actor Two | 4K Remastered',
    'Some Music Label Malayalam',
    ['Kanninima Neele', 'Some Music Label Malayalam'],
  ],
  ['Punchiri Thanjum', 'Bijibal - Topic', ['Punchiri Thanjum', 'Bijibal']],
  [
    'A very long live version title (Live at the Royal Albert Hall, London, 2011) [Remastered 2021]',
    'Adele',
  ],
  ['കണ്ണിനിമ നീളെ', 'ഗോപി സുന്ദർ, ശ്രേയ ഘോഷാൽ'],
  ['கண்ணம்மா (Kannamma)', 'சந்தோஷ் நாராயணன், Pradeep Kumar'],
  ['夜に駆ける 夜に駆ける 夜に駆ける', 'YOASOBI'],
  ['نسم علينا الهوى', 'فيروز'],
  ['🔥 LoFi Beats to Code / Relax to 🎧 24/7', 'DJ <b>Not Bold</b> & Friends'],
  [
    'Supercalifragilisticexpialidocious_FINAL_v2_1080p_x264_AAC',
    'averylongchannelnamewithoutanyspacesatall',
  ],
  ['A Posse Cut', TWELVE.map((name) => `Artist ${name}`).join(', ')],
  ['Some Title', ''],
  // Only these two are too long to be shown whole.
  ['An endless title '.repeat(18).slice(0, 300), 'Many a singer, '.repeat(20)],
  ['題'.repeat(300), 'x'.repeat(300)],
]
const ABSURD = 200
/** Phones, tablets, desktops, and either side of where a layout changes: the
    homepage's row at 38rem of text, the boxes on Now at 48rem. */
const WIDTHS = [
  ...[320, 344, 360, 375, 390, 412, 430, 480, 600, 660, 664, 668, 672, 676],
  ...[680, 767, 768, 820, 844, 1024, 1280, 1920],
]

for (const [path, parts] of [
  [
    '/',
    {
      row: '.readout',
      weather: "[data-part='weather']",
      song: "[data-part='music']",
      title: "[data-part='music'] a",
      others: [
        "[data-part='weather-icon']",
        '.readout-item:first-child .readout-text',
      ],
    },
  ],
  [
    '/now/',
    {
      row: '.pill-group',
      weather: '.lw-weather',
      song: '.now-playing-widget',
      title: '#np-track',
      others: ['.lw-icon', '.lw-pill .pill-stack'],
    },
  ],
] as const)
  test(`any song fits at any width on ${path}`, async ({ page }) => {
    let song = SONGS[0]!
    /** Every other one, as what is beside its name then reads differently. */
    const isPlaying = () => SONGS.indexOf(song) % 2 === 1
    const sizes = WIDTHS.map((width): [number, number] => [width, 100])
    // On Now, the clock next to the song is too wide for this already.
    if (path === '/') sizes.push([390, 200], [768, 200], [1280, 200])
    await page.clock.install()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await playSongs(page, () => ({
      title: song[0],
      artist: song[1],
      playing: isPlaying(),
    }))
    await setWeather(page, { weather_code: 2, cloud_cover: 45 })
    // In a frame, which can be given every width without asking the browser for a
    // new window each time.
    await page.route('**/frame', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<iframe src="${path}" style="border: 0; height: 800px"></iframe>`,
      })
    )
    await page.goto('/frame')
    const site = page.frames()[1]!
    await expect(site.locator(parts.song)).toBeAttached()
    // The sky would be drawn anew at every width.
    await site.addStyleTag({ content: 'home-sky { display: none }' })
    await site.evaluate(() => document.fonts.ready)
    const problems: string[] = []
    for (song of SONGS) {
      // Each is swapped in while the page is open, as when a song ends.
      const start = (song[2] ?? song)[0].slice(0, 20).trim()
      await untilRefreshed(page, async () =>
        expect(await site.locator(parts.title).textContent()).toContain(start)
      )
      const found = await site.evaluate(
        ({ parts, song, shown, isAbsurd, playing, sizes }) => {
          const find = (part: string) =>
            document.querySelector<HTMLElement>(part)!
          const problemsAt = ([width, text]: [number, number]) => {
            window.frameElement!.setAttribute('width', String(width))
            document.documentElement.style.fontSize = `${text}%`
            const problems: string[] = []
            const check = (ok: boolean, problem: string) => {
              if (!ok) problems.push(problem)
            }
            /** Where the words are, not the box around them. */
            const linesOf = (el: Element) => {
              const range = document.createRange()
              range.selectNodeContents(el)
              return [...range.getClientRects()].filter((r) => r.width > 0)
            }
            const title = find(parts.title)
            const line = find(`${parts.song} .song-by`)
            const names = [...line.querySelectorAll('bdi')]
            const status = find(`${parts.song} .song-when`)
            const column = find('article').getBoundingClientRect()
            const row = find(parts.row).getBoundingClientRect()
            const icon = find(
              `${parts.song} music-icon`
            ).getBoundingClientRect()
            // With text twice as large, the menu is too wide already.
            check(
              text > 100 || document.documentElement.scrollWidth <= innerWidth,
              'page scrolls sideways'
            )

            const words = [
              linesOf(title),
              names.flatMap(linesOf),
              linesOf(status),
            ]
            for (const { left, right } of words.flat())
              check(
                left >= Math.max(column.left, row.left) - 1 &&
                  right <= Math.min(column.right, row.right) + 1,
                'words outside the text column'
              )

            const boxes = [
              [icon],
              ...words,
              ...parts.others.map((part) =>
                part.includes('icon')
                  ? [find(part).getBoundingClientRect()]
                  : linesOf(find(part))
              ),
            ]
            const overlap = (a: DOMRect, b: DOMRect) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4
            boxes.forEach((some, i) => {
              for (const others of boxes.slice(i + 1))
                check(
                  !some.some((a) => others.some((b) => overlap(a, b))),
                  'parts overlap'
                )
            })

            check(
              status.innerText.includes(playing ? 'Now playing' : 'd ago'),
              'status incomplete'
            )
            check(words[2]!.length > 0, 'status hidden')
            check(
              words[2]!.every(
                ({ top }) => Math.abs(top - words[2]![0]!.top) < 6
              ),
              'status broken in two'
            )
            // Never behind a dot at the start of a line: next to the last name, or
            // below it where the dot is out of sight.
            const last = words[1]!.at(-1)
            const dot = status.querySelector('.song-dot')
            const edge = line.getBoundingClientRect().left
            check(!last === !dot, 'dot without a name')
            check(
              !last ||
                Math.abs(last.bottom - words[2]![0]!.bottom) < 6 ||
                dot!.getBoundingClientRect().right <= edge + 1,
              'status behind a lonely dot'
            )

            // Cut by a box, or by us.
            for (const [name, el, inPage, whole] of [
              ['title', title, title.textContent!, shown[0]],
              [
                'artist',
                line,
                names.map((el) => el.textContent).join(' '),
                shown[1],
              ],
            ] as const) {
              let box: HTMLElement | null = el
              for (; box && box !== document.body; box = box.parentElement)
                if (getComputedStyle(box).overflow !== 'visible')
                  check(
                    box.scrollWidth <= box.clientWidth &&
                      box.scrollHeight <= box.clientHeight + 1,
                    `${name} cut off`
                  )
              const isWhole =
                inPage.replaceAll('\u200b', '').trim() === whole.trim()
              check(isWhole || isAbsurd, `${name} not whole`)
            }

            const weather = find(parts.weather)
            const forecast = weather.textContent
            const place = () => linesOf(title)[0]!.left
            const before = place()
            weather.textContent = 'night'
            check(place() === before, 'the weather moves the song')
            weather.textContent = forecast
            return [...new Set(problems)].map(
              (problem) =>
                `${width}px, ${text}% text, ${song[0].slice(0, 24)}: ${problem}`
            )
          }
          return sizes.flatMap(problemsAt)
        },
        {
          ...{ parts, song, playing: isPlaying(), sizes },
          shown: song[2] ?? ([song[0], song[1]] as const),
          isAbsurd: song[0].length > ABSURD,
        }
      )
      problems.push(...found)
    }
    expect(problems).toEqual([])
  })
