import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { frames, settle, warmUp, within } from './pacing.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** Frames only when the test says so, `ms` apart (a page that is not drawn, e.g. after Home, gets none). */
function fakeFrames() {
  let queue: (() => void)[] = []
  return {
    frame: (callback: () => void) => void queue.push(callback),
    async tick(ms = 16) {
      await vi.advanceTimersByTimeAsync(ms)
      const due = queue
      queue = []
      for (const callback of due) callback()
      await vi.advanceTimersByTimeAsync(0)
    },
  }
}

/** Resolution state of a promise, for synchronous checks. */
function track(promise: Promise<unknown>) {
  const state = { done: false }
  void promise.then(() => (state.done = true))
  return state
}

const never = new Promise<void>(() => {})

test('within: the promise, a rejection, or the timeout', async () => {
  const late = track(within(never, 300))
  const failed = track(within(Promise.reject(new Error('no bridge')), 300))
  await vi.advanceTimersByTimeAsync(0)
  expect(failed.done).toBe(true)
  await vi.advanceTimersByTimeAsync(299)
  expect(late.done).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(late.done).toBe(true)
})

test('frames: after the frames, or the timeout when none come (Home pressed), or a tap', async () => {
  const f = fakeFrames()
  const painted = track(frames(f.frame, 2, 200))
  await f.tick()
  expect(painted.done).toBe(false)
  await f.tick()
  expect(painted.done).toBe(true)

  const blind = track(frames(fakeFrames().frame, 2, 200))
  await vi.advanceTimersByTimeAsync(199)
  expect(blind.done).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(blind.done).toBe(true)

  let tap!: () => void
  const tapped = track(frames(fakeFrames().frame, 2, 200, new Promise<void>((r) => (tap = r))))
  tap()
  await vi.advanceTimersByTimeAsync(0)
  expect(tapped.done).toBe(true)
})

test('settle: once frames come on time again; a slow frame starts the count over', async () => {
  const f = fakeFrames()
  const smooth = track(settle(f.frame, 800))
  // two frames for the commit, a slow one (raster), then four on time
  await f.tick()
  await f.tick()
  await f.tick(400)
  for (let i = 0; i < 3; i++) await f.tick()
  expect(smooth.done).toBe(false)
  await f.tick()
  expect(smooth.done).toBe(true)
})

test('settle: without frames (screen off, UI thread stalled) after max, at once on a tap', async () => {
  const blind = track(settle(fakeFrames().frame, 500))
  await vi.advanceTimersByTimeAsync(499)
  expect(blind.done).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(blind.done).toBe(true)

  let tap!: () => void
  const tapped = track(settle(fakeFrames().frame, 500, new Promise<void>((r) => (tap = r))))
  tap()
  await vi.advanceTimersByTimeAsync(0)
  expect(tapped.done).toBe(true)
})

test('warmUp: runs the held animations at 1/1000 speed, then seeks them to their start at full speed', async () => {
  const f = fakeFrames()
  const animations = [
    { currentTime: 0 as number | null, playbackRate: 1 },
    { currentTime: 0 as number | null, playbackRate: 1 },
  ]
  const warm = track(warmUp(() => animations, f.frame, 1000, 800))
  await f.tick()
  await f.tick()
  // warming: started behind the hold, nearly standing still
  expect(animations).toEqual(animations.map(() => ({ currentTime: 1000, playbackRate: 0.001 })))
  // the slow frame while the layers are rastered, then smooth frames
  animations[0]!.currentTime = 1000.4
  await f.tick(450)
  for (let i = 0; i < 6; i++) await f.tick()
  expect(warm.done).toBe(true)
  // from the start: the hold is over exactly now
  expect(animations).toEqual(animations.map(() => ({ currentTime: 1000, playbackRate: 1 })))
})

test('warmUp: a tap or missing frames end it, the animations still at their start', async () => {
  const animations = [{ currentTime: 0 as number | null, playbackRate: 1 }]
  let tap!: () => void
  const tapped = track(
    warmUp(() => animations, fakeFrames().frame, 1000, 800, new Promise<void>((r) => (tap = r))),
  )
  tap()
  await vi.advanceTimersByTimeAsync(0)
  expect(tapped.done).toBe(true)
  expect(animations[0]).toEqual({ currentTime: 1000, playbackRate: 1 })

  const blind = track(warmUp(() => animations, fakeFrames().frame, 1000, 800))
  await vi.advanceTimersByTimeAsync(200 + 800)
  expect(blind.done).toBe(true)
})
