import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import { commonScale, findDifference } from '../../scripts/look-images'
import { planChecks } from '../../scripts/pages'

test('site checks visit new routes even when there is no picture to compare', () => {
  expect(planChecks(['/', '/new/'], ['/', '/gone/'])).toEqual({
    visits: [
      { path: '/', compare: true },
      { path: '/new/', compare: false },
    ],
    removed: ['/gone/'],
  })
})

function image(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
}

test('a width change counts even when all the pixels are the same color', async () => {
  const before = await image(10, 20)
  const after = await image(11, 20)
  expect(await findDifference(before, after)).toMatchObject({ wider: 1 })
  expect(await findDifference(after, before)).toMatchObject({ wider: -1 })
  expect(await findDifference(before, before)).toBeNull()
})

test('a close-up beside a split page uses the same scale as its columns', async () => {
  const short = [await image(300, 4500)]
  const tall = [await image(100, 1600), await image(100, 20)]
  const [a, b] = await commonScale([short, tall])
  expect(await sharp(a![0]).metadata()).toMatchObject({
    width: 100,
    height: 1500,
  })
  expect(b).toEqual(tall)
  expect(await commonScale([short])).toEqual([short])
})
