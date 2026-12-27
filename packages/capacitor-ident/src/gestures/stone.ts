import { FOOT, type Shape } from '../geometry.ts'
import { LENGTH, STONE_HIT as HIT } from '../timeline.ts'
import { fill, ground, inOut, out, seg, sign, unitAt, type Stage } from './draw.ts'

/** The crack from the top (-1) over the foot of the sign (0) to the bottom (1): how far it is off the middle, units */
const CRACK: [off: number, at: number][] = [
  [0.6, -1.1],
  [-0.45, -0.88],
  [1.05, -0.75],
  [-0.9, -0.58],
  [0.65, -0.43],
  [-0.35, -0.31],
  [0.5, -0.17],
  [-0.3, -0.08],
  [0, 0],
  [1.1, 0.17],
  [-0.75, 0.39],
  [0.9, 0.59],
  [-1, 0.83],
  [0.35, 1.14],
]
/** The bands of the broken stone from its skin (the ground) inwards */
const BANDS = ['#57534E', '#D6B95F', '#C0561F', '#E2A4AE', '#F5F5F4', '#2F8A5F', '#9877D0']
const CHIPS: [side: number, far: number, up: number, size: number, color: string][] = [
  [-1, 5.2, 4.2, 0.9, '#C0561F'],
  [1, 4.4, 5, 0.7, '#D6B95F'],
  [-1, 2.6, 6, 0.6, '#78716C'],
  [1, 6.4, 3, 0.8, '#78716C'],
  [-1, 7.4, 2.4, 0.5, '#D6B95F'],
  [1, 2.2, 6.8, 0.5, '#9877D0'],
]
/** the halves start to part */
const OPEN = 560

/** units above its place: lifted, then dropped; after the hit it gives a little */
const height = (t: number) =>
  t < 320
    ? out(seg(t, 100, 320)) * 3.2
    : t < HIT
      ? 3.2 * (1 - seg(t, 320, HIT) ** 2)
      : -Math.sin(seg(t, HIT, HIT + 160) * Math.PI) * 0.35

function chips(ctx: CanvasRenderingContext2D, t: number, u: number) {
  const k = seg(t, HIT, HIT + 500)
  if (k <= 0 || k >= 1) return
  CHIPS.forEach(([side, far, up, size, color], i) => {
    const r = size * 0.35
    const chip: Shape = {
      x: side * (0.6 + far * k),
      y: FOOT - up * 2.48 * k * (1 - k * 0.95),
      w: size * 1.3,
      h: size,
      corners: [r, r, r, r],
      cut: true,
      rot: side * k * (260 + i * 60),
    }
    ctx.globalAlpha = 1 - k ** 4
    fill(ctx, chip, u, color)
  })
  ctx.globalAlpha = 1
}

/** Stone: the sign drops, the ground cracks and breaks open like a geode, and the app lies inside. */
export function stone(stage: Stage, t: number) {
  const { ctx, width, height: tall, look } = stage
  if (t >= LENGTH.stone) return
  const u = unitAt(stage, t)
  const foot = FOOT * u
  const shake = t > HIT ? Math.exp(-(t - HIT) / 77) : 0
  ctx.translate(Math.sin(t * 0.095) * 5 * shake, Math.cos((t - HIT) * 0.08) * 11 * shake)

  /** the crack in px; every band has an edge of its own */
  const edge = (band: number) =>
    CRACK.map(([off, at], j): [number, number] => [
      (off + (band ? Math.sin(j * 2.3 + band * 1.7) * 0.36 : 0)) * u,
      foot + at * (at < 0 ? foot + tall / 2 : tall / 2 - foot),
    ])

  if (t < OPEN + 40) {
    ground(stage)
    sign(ctx, u, look.ink, -height(t))
    const run = out(seg(t, HIT, HIT + 200))
    if (run > 0) {
      // the crack runs from the foot to both ends
      const reach = run * 1.2
      const line = edge(0)
      ctx.beginPath()
      for (const way of [-1, 1]) {
        const part = CRACK.map(([, at], i) => ({ at: at * way, p: line[i]! })).filter(
          ({ at }) => at >= 0,
        )
        part.sort((a, b) => a.at - b.at)
        ctx.moveTo(...part[0]!.p)
        for (let i = 1; i < part.length; i++) {
          const [from, to] = [part[i - 1]!, part[i]!]
          const k = seg(reach, from.at, to.at)
          if (k <= 0) break
          ctx.lineTo(from.p[0] + (to.p[0] - from.p[0]) * k, from.p[1] + (to.p[1] - from.p[1]) * k)
        }
      }
      ctx.strokeStyle = BANDS[1]!
      ctx.lineJoin = 'bevel'
      ctx.lineWidth = (0.15 + run * 0.22) * u
      ctx.stroke()
    }
  } else {
    // the innermost band moves last, so it is drawn first; the ground with its half of the sign lies on top
    const away = width * 0.55 + 4 * u
    for (let band = BANDS.length; band >= 0; band--) {
      const k = inOut(seg(t, OPEN + band * 26, OPEN + 600 + band * 34))
      if (k >= 1) continue
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(side * k * away, tall / 2 + 120)
        ctx.rotate(side * k * 0.12)
        ctx.translate(0, -tall / 2 - 120)
        const far = side * (width + 200)
        ctx.beginPath()
        for (const [x, y] of edge(band)) ctx.lineTo(x, y)
        ctx.lineTo(far, tall)
        ctx.lineTo(far, -tall)
        ctx.closePath()
        ctx.fillStyle = band ? BANDS[band - 1]! : look.ground
        ctx.fill()
        if (!band) {
          ctx.clip()
          sign(ctx, u, look.ink, -height(t))
        }
        ctx.restore()
      }
    }
  }
  chips(ctx, t, u)
}
