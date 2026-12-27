import { FOOT, SIGN } from '../geometry.ts'
import { LENGTH, RADAU_DROP } from '../timeline.ts'
import { clamp, fill, ground, mix, out, seg, unitAt, type Stage } from './draw.ts'

const [CREAM, ORANGE] = ['#FFF6E8', '#FF5A00']
/** how far each stroke leans in the air, degrees, and its color there (the stem keeps its own) */
const LEAN = [-9, 16, -14, 7, -4]
const LOUD = [ORANGE, CREAM, ORANGE, CREAM, undefined]
const LAND = 800
/** the stem below, the bars above it */
const ORDER = [4, 0, 1, 2, 3]
const RAYS = [-88, -68, -48, 48, 68, 88]

/**
 * The whole ground is a wall in front of the app. The crash tears it off: it swings from its top left corner, then
 * that gives way too.
 */
function wall({ ctx, width, height }: Stage, t: number) {
  const swing = Math.max(0, t - LAND - 40) / 1000
  const drop = seg(t, RADAU_DROP, LENGTH.radau) ** 2
  const deg = 10 * (1 - Math.exp(-swing * 5) * Math.cos(swing * 15)) + 16 * drop
  ctx.translate(-width / 2, -height / 2 + drop * height * 1.15)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.translate(width / 2, height / 2)
}

/** Radau: the sign ducks, jumps, nearly falls apart in the air and crashes down so hard that the wall comes off. */
export function radau(stage: Stage, t: number) {
  const { ctx, look } = stage
  if (t >= LENGTH.radau) return
  const u = unitAt(stage, t)
  const shake = t > LAND ? Math.exp(-(t - LAND) / 100) : 0
  ctx.save()
  wall(stage, t)
  ground(stage, 0)
  ctx.translate(Math.sin(t * 0.095) * 5 * shake, Math.cos(t * 0.08) * 8 * shake)

  const burst = seg(t, LAND, LAND + 340)
  if (burst > 0 && burst < 1)
    RAYS.forEach((deg, i) => {
      const a = ((deg - 90) * Math.PI) / 180
      const [from, to] = [mix(3, 12.4, out(burst) ** 1.6), mix(3, 13.6, out(burst))]
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * from * u, (FOOT + Math.sin(a) * from) * u)
      ctx.lineTo(Math.cos(a) * to * u, (FOOT + Math.sin(a) * to) * u)
      ctx.strokeStyle = i % 2 ? CREAM : ORANGE
      ctx.lineWidth = 0.8 * (1 - burst) * u
      ctx.lineCap = 'round'
      ctx.stroke()
    })

  const duck = Math.sin(seg(t, 140, 400) * Math.PI) * 0.24
  const since = (t - LAND) / 1000
  const squash = since > 0 ? Math.exp(-since * 7.5) * Math.cos(since * 23) * 0.36 : 0
  const [sx, sy] = [1 + (duck + squash) * 0.55, 1 - duck - squash]
  const air = seg(t, 320, LAND)
  const up = 4 * air * (1 - air)
  for (const i of ORDER) {
    const stroke = SIGN[i]!
    const loose = Math.sin(clamp((air - i * 0.02) / 0.95) * Math.PI)
    const rise = up * (5.2 + (4 - (stroke.y + FOOT) / 3) * 1.25)
    const shape = {
      ...stroke,
      x: stroke.x * sx * (1 + loose * 0.12),
      y: FOOT + (stroke.y - FOOT) * sy - rise,
      w: stroke.w * sx,
      h: stroke.h * sy,
      corners: stroke.corners.map((r) => r * Math.min(sx, sy)) as typeof stroke.corners,
      rot: LEAN[i]! * loose,
    }
    fill(ctx, shape, u, loose > 0.17 ? (LOUD[i] ?? look.ink) : look.ink)
  }
  ctx.restore()
}
