import { expect, test } from 'vitest'
import { FOOT, SIGN } from '../geometry.ts'
import { LOOKS, type GestureName } from '../looks.ts'
import { LENGTH } from '../timeline.ts'
import { GESTURES } from './index.ts'

const noop = () => {}

/** A canvas that notes what is filled, in which color. */
function canvas() {
  const fills: { color: string; box?: number[] }[] = []
  let box: number[] = []
  const add = (x: number, y: number) => {
    box = box.length
      ? [Math.min(box[0]!, x), Math.min(box[1]!, y), Math.max(box[2]!, x), Math.max(box[3]!, y)]
      : [x, y, x, y]
  }
  const ctx = {
    fillStyle: '',
    globalAlpha: 1,
    beginPath: () => (box = []),
    moveTo: add,
    lineTo: add,
    bezierCurveTo: (...p: number[]) => add(p[4]!, p[5]!),
    closePath: noop,
    clip: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    stroke: noop,
    fill: () => fills.push({ color: ctx.fillStyle, box }),
    fillRect: () => fills.push({ color: ctx.fillStyle }),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills }
}

const frame = (name: GestureName, t: number, width = 390, height = 844) => {
  const { ctx, fills } = canvas()
  GESTURES[name]({ ctx, width, height, look: LOOKS[name].light }, t)
  return fills
}

for (const name of Object.keys(LOOKS) as GestureName[]) {
  test(`${name}: the first frame is the native splash`, () => {
    const { ground, ink } = LOOKS[name].light
    const [first, ...strokes] = frame(name, 0)
    expect(first!.color).toBe(ground)
    expect(new Set(strokes.map((f) => f.color))).toEqual(new Set([ink]))
    // 140 px wide, in the middle
    const xs = strokes.flatMap((f) => [f.box![0]!, f.box![2]!])
    const ys = strokes.flatMap((f) => [f.box![1]!, f.box![3]!])
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-70, 70])
    expect(Math.min(...ys)).toBeCloseTo(-FOOT * 10)
    expect(Math.max(...ys)).toBeCloseTo(FOOT * 10)
  })

  test(`${name}: nothing is left over the app at the end`, () => {
    expect(frame(name, LENGTH[name])).toEqual([])
  })

  test(`${name}: every frame draws on phones, tablets and in landscape`, () => {
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [1032, 1376],
    ] as const)
      for (let t = 0; t < LENGTH[name]; t += 10)
        for (const { box } of frame(name, t, w, h))
          for (const n of box ?? []) expect(Number.isFinite(n)).toBe(true)
  })
}

test('the sign has the five strokes of the logo and fits the icon circle of the Android splash', () => {
  expect(SIGN).toHaveLength(5)
  expect(Math.hypot(7, FOOT) * 10).toBeLessThan(96)
})
