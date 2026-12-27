import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

/** See "Icons" in DESIGN.md. The first line is for new icons. */
const ICON_SETS = [
  ...['ph', 'ri', 'simple-icons', 'meteocons'],
  ...['arcticons', 'bx', 'carbon', 'cbi', 'codicon', 'f7', 'fluent-emoji-flat'],
  ...['grommet-icons', 'lucide', 'material-symbols', 'mdi', 'mingcute'],
  ...['tabler', 'uil'],
]

test('icons come from the sets already in use', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(astro|ts|mdx|json)$/.test(name))
    .map((name) => join('src', name))
  const strangers = files.flatMap((file) =>
    [
      ...readFileSync(file, 'utf8').matchAll(
        /(?<![\w-])(?:u-)?(?:dark:)?i-([a-z0-9]+(?:[-:][a-z0-9]+)+)/g
      ),
    ]
      .map(([, icon]) => icon!)
      .filter(
        (icon) =>
          !ICON_SETS.some(
            (set) =>
              /^[-:]/.test(icon.slice(set.length)) && icon.startsWith(set)
          )
      )
      .map((icon) => `${file}: ${icon}`)
  )
  expect(strangers).toEqual([])
})
