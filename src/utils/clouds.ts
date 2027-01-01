// Clouds, drawn rather than downloaded: one strip of noise whose ends meet, so
// it can drift forever, coloured by the light it is in.
type Rgb = [r: number, g: number, b: number]

export interface CloudLight {
  /** The side facing the sun. */
  lit: Rgb
  /** The underside. */
  shade: Rgb
  /** Opacity of the thickest cloud. */
  alpha: number
}

export const CLOUD_WIDTH = 512
export const CLOUD_HEIGHT = 176
const OCTAVES = 6
/** Cells across and down in the first octave: clouds are wider than tall. */
const CELLS_X = 4
const CELLS_Y = 3
/** Picked among 400: its clouds are spread so evenly that a phone, which sees half a
    strip, always has some, and no third of a wide screen stays bare. */
const SEED = 373

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

function hash(x: number, y: number, octave: number) {
  let h = (x * 374761393 + y * 668265263 + (octave + SEED) * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

let field: Float32Array | undefined

/** Noise levelled so that a value is its own rank: 30% of it is below 0.3. */
function getField(): Float32Array {
  if (field) return field
  const noise = new Float32Array(CLOUD_WIDTH * CLOUD_HEIGHT)
  let amplitude = 0.5
  for (let octave = 0; octave < OCTAVES; octave++) {
    const cellsX = CELLS_X * 2 ** octave
    const cellsY = CELLS_Y * 2 ** octave
    for (let py = 0; py < CLOUD_HEIGHT; py++) {
      const y = (py / CLOUD_HEIGHT) * cellsY
      const row = Math.floor(y)
      const v = smoothstep(0, 1, y - row)
      for (let px = 0; px < CLOUD_WIDTH; px++) {
        const x = (px / CLOUD_WIDTH) * cellsX
        const column = Math.floor(x)
        const u = smoothstep(0, 1, x - column)
        const next = (column + 1) % cellsX
        const top =
          hash(column, row, octave) * (1 - u) + hash(next, row, octave) * u
        const bottom =
          hash(column, row + 1, octave) * (1 - u) +
          hash(next, row + 1, octave) * u
        noise[py * CLOUD_WIDTH + px]! +=
          amplitude * (top * (1 - v) + bottom * v)
      }
    }
    amplitude *= 0.52
  }

  const BINS = 2048
  const below = new Float32Array(BINS)
  const binOf = (value: number) => Math.min(BINS - 1, Math.floor(value * BINS))
  for (const value of noise) below[binOf(value)]! += 1 / noise.length
  for (let bin = 1; bin < BINS; bin++) below[bin]! += below[bin - 1]!
  field = noise.map((value) => below[binOf(value)]!)
  return field
}

/** Paint the strip for a share of sky covered, from 0 to 1. */
export function paintClouds(
  canvas: HTMLCanvasElement,
  cover: number,
  { lit, shade, alpha }: CloudLight
) {
  canvas.width = CLOUD_WIDTH
  canvas.height = CLOUD_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return

  const heights = getField()
  const image = context.createImageData(CLOUD_WIDTH, CLOUD_HEIGHT)
  const { data } = image
  // Two layers are drawn, one behind the other, so each needs only about half. As the
  // sky closes, each has to close too, and no small step may open a hole.
  const whole = Math.min(1, cover)
  const share = (whole + whole ** 3) / 2
  const edge = 1 - share
  // The less cloud, the quicker it thickens. With one slow ramp for all, a few clouds
  // would be nothing but their own thin rims.
  const rim = Math.min(0.42, 0.12 + share * 0.45)
  for (let y = 0; y < CLOUD_HEIGHT; y++) {
    // Thin out towards the strip's own top and bottom, so neither edge shows.
    const inside = y / CLOUD_HEIGHT
    const fade = smoothstep(0, 0.3, inside) * smoothstep(0, 0.3, 1 - inside)
    const above = Math.max(0, y - 7) * CLOUD_WIDTH
    for (let x = 0; x < CLOUD_WIDTH; x++) {
      const i = y * CLOUD_WIDTH + x
      const height = heights[i]!
      if (height <= edge) continue
      const thickness = smoothstep(edge, edge + rim, height)
      // Less cloud overhead means more light on this part of it.
      const light = Math.max(
        0,
        Math.min(1, 0.5 + (height - heights[above + x]!) * 1.9)
      )
      const pixel = i * 4
      data[pixel] = shade[0] + (lit[0] - shade[0]) * light
      data[pixel + 1] = shade[1] + (lit[1] - shade[1]) * light
      data[pixel + 2] = shade[2] + (lit[2] - shade[2]) * light
      data[pixel + 3] = 255 * alpha * thickness * fade
    }
  }
  context.putImageData(image, 0, 0)
}
