import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'
import { createGenerator } from 'unocss'

import unoConfig from '../../unocss.config'

/** The first line is for new icons. The second has one each: VS Code, and the turtle. */
const ICON_SETS = [
  ...['ph', 'simple-icons', 'meteocons'],
  ...['mdi', 'fluent-emoji-high-contrast'],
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

// Without one, the page looks different on the dev server than once it is built.
test('a class after a value in a template gets its rule', async () => {
  const uno = await createGenerator(unoConfig)
  const { css } = await uno.generate(
    '<div class={`icon ${item.icon} text-2xl`} />',
    { preflights: false }
  )
  expect(css).toContain('.text-2xl')
})

test('utility modifiers cannot bypass the rule against !important', async () => {
  const uno = await createGenerator(unoConfig)
  for (const name of ['op-85!', '!op-85', 'hover:important:op-85'])
    await expect(uno.generate(`<div class="${name}"/>`)).rejects.toThrow(
      '!important'
    )
})

test('the guides for agents stay within 600 words each', () => {
  for (const path of ['AGENTS.md', 'DESIGN.md'])
    expect(
      readFileSync(path, 'utf8').trim().split(/\s+/).length,
      path
    ).toBeLessThanOrEqual(600)
})
