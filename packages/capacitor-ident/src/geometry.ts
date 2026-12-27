/**
 * The taulit sign and the shapes the gestures are drawn from, the one source of the ident's picture: the overlay
 * (gestures), the Android splash drawable and the iOS launch images (native/generate.ts).
 *
 * Units: the sign is 14 wide, its middle is 0, 0. Every corner is a quarter circle, or straight (`cut`).
 */
type Corners = [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number]
export type Shape = {
  /** the middle */
  x: number
  y: number
  w: number
  h: number
  corners: Corners
  /** degrees */
  rot?: number
  cut?: boolean
}

const STROKE = 11 / 8
/** the sign is 2 × FOOT high, the stem ends at FOOT */
export const FOOT = (12 + STROKE / 2) / 2

const bar = (from: number, to: number, top: number): Shape => ({
  x: (from + to) / 2,
  y: top + STROKE / 2 - FOOT,
  w: to - from,
  h: STROKE,
  corners: [0, 0, 1, 1],
})
/** The five strokes: top bar, the two short ones, lower bar, stem. */
export const SIGN: Shape[] = [
  bar(-7, 7, 0),
  bar(-4.5, -1.5, 4),
  bar(1.5, 4.5, 4),
  bar(-4.5, 4.5, 6),
  {
    x: 0,
    y: STROKE / 4,
    w: STROKE,
    h: 2 * FOOT - STROKE / 2,
    corners: [0, 0, STROKE / 2, STROKE / 2],
  },
]

/** Size of one unit on the native splash (dp on Android, pt on iOS): the sign fits Android's 192 dp icon circle. */
export const NATIVE_UNIT = 10
/** Size of one unit while the ident plays, in px */
export const unitFor = (width: number, height: number) =>
  Math.max(6, Math.min(width * 0.0349, height * 0.0161, 21))

type Point = [x: number, y: number]
export type Step = { line: Point } | { curve: [Point, Point, Point] }

/** The outline of a shape in units: a start and the way around it. */
export function outline({ x, y, w, h, corners: [tl, tr, br, bl], rot = 0, cut }: Shape) {
  const angle = (rot * Math.PI) / 180
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const at = (px: number, py: number): Point => [x + px * c - py * s, y + px * s + py * c]
  const [r, b] = [w / 2, h / 2]
  const steps: Step[] = []
  const corner = ([x0, y0]: Point, [kx, ky]: Point, [x1, y1]: Point) => {
    steps.push({ line: at(x0, y0) })
    if (x0 === x1 && y0 === y1) return
    // 0.5523 makes a quarter circle
    const k = 0.5523
    steps.push(
      cut
        ? { line: at(x1, y1) }
        : {
            curve: [
              at(x0 + (kx - x0) * k, y0 + (ky - y0) * k),
              at(x1 + (kx - x1) * k, y1 + (ky - y1) * k),
              at(x1, y1),
            ],
          },
    )
  }
  corner([r - tr, -b], [r, -b], [r, -b + tr])
  corner([r, b - br], [r, b], [r - br, b])
  corner([-r + bl, b], [-r, b], [-r, b - bl])
  corner([-r, -b + tl], [-r, -b], [-r + tl, -b])
  return { start: at(-r + tl, -b), steps }
}

const n = (p: Point) => p.map((v) => +v.toFixed(3)).join(',')
/** SVG path of the whole sign (Android vector drawable, tests) */
export const signPath = () =>
  SIGN.map((shape) => {
    const { start, steps } = outline(shape)
    return `M${n(start)} ${steps.map((s) => ('line' in s ? `L${n(s.line)}` : `C${s.curve.map(n).join(' ')}`)).join(' ')} Z`
  }).join(' ')

/** The sign as polygons, for the launch images */
export const signPolygons = () =>
  SIGN.map((shape) => {
    const { start, steps } = outline(shape)
    const points = [start]
    for (const step of steps) {
      if ('line' in step) points.push(step.line)
      else {
        const [x0, y0] = points.at(-1)!
        const [[x1, y1], [x2, y2], [x3, y3]] = step.curve
        for (let i = 1; i <= 24; i++) {
          const [t, u] = [i / 24, 1 - i / 24]
          const mix = (a: number, p: number, q: number, d: number) =>
            u * u * u * a + 3 * u * u * t * p + 3 * u * t * t * q + t * t * t * d
          points.push([mix(x0, x1, x2, x3), mix(y0, y1, y2, y3)])
        }
      }
    }
    return points
  })
