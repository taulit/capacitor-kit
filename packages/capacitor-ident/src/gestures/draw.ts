import { NATIVE_UNIT, outline, SIGN, unitFor, type Shape } from '../geometry.ts'
import type { Look } from '../looks.ts'

/** What a gesture draws on: a canvas of the screen's size in CSS px, cleared before every frame. */
export type Stage = {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  look: Look
}

export const clamp = (n: number) => Math.max(0, Math.min(1, n))
/** 0 to 1 while `t` goes from `a` to `b` */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const inOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2)
export const out = (k: number) => 1 - (1 - k) ** 3
export const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** px per unit: from the splash's size to the full one in the first moments */
export const unitAt = ({ width, height }: Stage, t: number) =>
  mix(NATIVE_UNIT, unitFor(width, height), out(seg(t, 0, 300)))

/** Adds a shape to the current path. The canvas' middle is 0, 0 and one unit is `u` px. */
function trace(ctx: CanvasRenderingContext2D, shape: Shape, u: number) {
  const { start, steps } = outline(shape)
  ctx.moveTo(start[0] * u, start[1] * u)
  for (const step of steps) {
    if ('line' in step) ctx.lineTo(step.line[0] * u, step.line[1] * u)
    else {
      const [a, b, c] = step.curve
      ctx.bezierCurveTo(a[0] * u, a[1] * u, b[0] * u, b[1] * u, c[0] * u, c[1] * u)
    }
  }
  ctx.closePath()
}

export function fill(ctx: CanvasRenderingContext2D, shape: Shape, u: number, color: string) {
  ctx.beginPath()
  trace(ctx, shape, u)
  ctx.fillStyle = color
  ctx.fill()
}

/** The sign in one color, `down` units below its place. One path, so no seams show. */
export function sign(ctx: CanvasRenderingContext2D, u: number, color: string, down = 0) {
  ctx.beginPath()
  for (const shape of SIGN) trace(ctx, { ...shape, y: shape.y + down }, u)
  ctx.fillStyle = color
  ctx.fill()
}

/** The ground over the whole screen and `over` px beyond, for a picture that shakes */
export function ground({ ctx, width, height, look }: Stage, over = 40) {
  ctx.fillStyle = look.ground
  ctx.fillRect(-width / 2 - over, -height / 2 - over, width + 2 * over, height + 2 * over)
}
