import { crc32, deflateSync } from 'node:zlib'

/** Draws filled polygons (even-odd) onto a square image and encodes it as PNG, without dependencies. */

type Shape = {
  polygons: [number, number][][]
  color: string
  /** pixels per unit and the position of unit 0,0 */
  scale: number
  x: number
  y: number
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** A point in units to pixels. */
const place = (shape: Shape, [x, y]: [number, number]) =>
  [shape.x + x * shape.scale, shape.y + y * shape.scale] as const

/** Anti-aliased coverage of a shape per pixel: 16 sample rows per pixel, exact coverage along x. */
function coverage(shape: Shape, size: number) {
  const SUB = 16
  const cover = new Float32Array(size * size)
  const edges = shape.polygons.flatMap((poly) =>
    poly.map((p, i) => {
      const q = poly[(i + 1) % poly.length]!
      return [...place(shape, p), ...place(shape, q)] as const
    }),
  )
  const ys = edges.flatMap(([, y0, , y1]) => [y0, y1])
  const top = Math.max(0, Math.floor(Math.min(...ys)))
  const bottom = Math.min(size, Math.ceil(Math.max(...ys)))
  for (let py = top; py < bottom; py++) {
    for (let s = 0; s < SUB; s++) {
      const sy = py + (s + 0.5) / SUB
      const xs: number[] = []
      for (const [x0, y0, x1, y1] of edges) {
        if (y0 <= sy === y1 <= sy) continue
        xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0))
      }
      xs.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, xs[i]!)
        const b = Math.min(size, xs[i + 1]!)
        for (let px = Math.floor(a); px < b; px++) {
          const c = Math.min(b, px + 1) - Math.max(a, px)
          if (c > 0) cover[py * size + px]! += c / SUB
        }
      }
    }
  }
  return cover
}

/** A PNG chunk: length, type, data, CRC. */
function chunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length)
  head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])))
  return Buffer.concat([head, data, crc])
}

/**
 * A square PNG: `background` with the shapes on top, as RGB (opaque, no alpha channel to store or decode), or RGBA
 * on a transparent background when `background` is null.
 */
export function png(size: number, background: string | null, shapes: Shape[]) {
  const channels = background ? 3 : 4
  const stride = size * channels + 1
  const raw = Buffer.alloc(stride * size)
  const bg = background ? rgb(background) : [0, 0, 0, 0]
  const row = Buffer.alloc(stride)
  for (let x = 0; x < size; x++) row.set(bg, 1 + x * channels)
  for (let y = 0; y < size; y++) row.copy(raw, y * stride)
  for (const shape of shapes) {
    const cover = coverage(shape, size)
    const color = rgb(shape.color)
    for (let i = 0; i < cover.length; i++) {
      const a = Math.min(1, cover[i]!)
      if (a <= 0) continue
      const at = Math.floor(i / size) * stride + 1 + (i % size) * channels
      // "over" compositing; an opaque background keeps alpha 1
      const dstA = channels === 3 ? 1 : raw[at + 3]! / 255
      const outA = a + dstA * (1 - a)
      for (let c = 0; c < 3; c++)
        raw[at + c] = Math.round((color[c]! * a + raw[at + c]! * dstA * (1 - a)) / outA)
      if (channels === 4) raw[at + 3] = Math.round(outA * 255)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr.set([8, channels === 3 ? 2 : 6, 0, 0, 0], 8) // 8 bit RGB / RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    // without it iOS takes the colors as the display's own (P3), a shade off from the same ones in the app
    chunk('sRGB', Buffer.alloc(1)),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
