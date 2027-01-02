import { readFileSync } from 'node:fs'
import type satori from 'satori'

const logo = `data:image/svg+xml;base64,${Buffer.from(
  readFileSync('src/assets/logo.svg', 'utf8').replaceAll('currentColor', '#fff')
).toString('base64')}`

export interface Card {
  title: string
  /** Sentences under the title, one to a line. */
  intro?: string[]
  /** Small print at the foot. */
  meta?: string
}

type Style = Record<string, string | number>

const box = (style: Style, children: unknown) => ({
  type: 'div',
  props: { style: { display: 'flex', ...style }, children },
})

const sizeOf = (title: string) =>
  title.length > 46 ? 68 : title.length > 16 ? 78 : 104

/** The words of a card, to lay over a sky. */
export function ogImageMarkup({ title, intro = [], meta }: Card) {
  const words = [
    box(
      {
        fontSize: sizeOf(title),
        fontWeight: 700,
        lineHeight: 1.12,
        letterSpacing: '-0.025em',
        color: '#fff',
        textWrap: 'balance',
      },
      title
    ),
    ...intro.map((line, i) =>
      box(
        {
          marginTop: i ? 0 : 20,
          fontSize: 40,
          lineHeight: 1.4,
          color: '#c9c9c9',
        },
        line
      )
    ),
  ]
  if (meta)
    words.push(box({ marginTop: 24, fontSize: 32, color: '#a8a8a8' }, meta))

  const image = {
    type: 'img',
    props: { src: logo, width: 142, height: 90 },
  }
  return box(
    {
      position: 'absolute',
      left: 72,
      top: 56,
      width: 1056,
      height: 516,
      flexDirection: 'column',
      justifyContent: 'space-between',
      fontFamily: 'Inter',
    },
    [image, box({ flexDirection: 'column' }, words)]
  ) as Parameters<typeof satori>[0]
}
