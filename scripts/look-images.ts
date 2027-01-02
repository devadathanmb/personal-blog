import sharp from 'sharp'

export const ZOOM = 3

/** Split pages are captured at CSS resolution. Match their unsplit neighbors
 * to that scale before laying out a comparison. */
export async function commonScale(sides: Buffer[][]) {
  if (sides.every((columns) => columns.length <= 1)) return sides
  return Promise.all(
    sides.map(async (columns) => {
      if (columns.length !== 1) return columns
      const picture = sharp(columns[0])
      const { width } = await picture.metadata()
      return [
        await picture
          .resize(Math.round(width / ZOOM))
          .png()
          .toBuffer(),
      ]
    })
  )
}

/** Ignore small differences in how the browser rounds colors. */
export async function findDifference(before: Buffer, now: Buffer) {
  const decode = (picture: Buffer) =>
    sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const [a, b] = await Promise.all([decode(before), decode(now)])
  const rowLength = a.info.width * 3
  const rows = Math.min(a.info.height, b.info.height)
  const wider = b.info.width - a.info.width
  const taller = b.info.height - a.info.height
  if (wider) return { top: 0, bottom: rows, taller, wider }
  const isOther = (y: number) => {
    for (let i = y * rowLength; i < (y + 1) * rowLength; i++)
      if (Math.abs(a.data[i]! - b.data[i]!) > 3) return true
    return false
  }
  let top = 0
  while (top < rows && !isOther(top)) top++
  if (top === rows && !taller) return null
  let bottom = rows
  while (!taller && !isOther(bottom - 1)) bottom--
  return { top, bottom, taller, wider }
}
