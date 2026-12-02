import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { chooseMode, createIdent, shouldPlay, type IdentView } from './controller.ts'
import {
  APP_WAIT,
  FAILSAFE,
  FIRST_FRAME_WAIT,
  FRAME_WAIT,
  HARD_CAP,
  LAUNCH_WAIT,
  SKIP_FADE,
  SPLASH_WAIT,
  START_WAIT,
  TIMELINES,
  WARM_WAIT,
} from './timeline.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/**
 * A view recording what the controller asked for, with the time since the start; `prepare`: its fade starts that
 * many ms after exit() (Android: the app's first frame below the still final frame).
 */
function fakeView(prepare = 0) {
  const start = Date.now()
  const log: string[] = []
  const at = () => Date.now() - start
  const view: IdentView = {
    play: (mode) => log.push(`play ${mode} @${at()}`),
    exit: (ms, reason) => {
      log.push(`exit ${ms}${reason === 'natural' ? '' : ` ${reason}`} @${at()}`)
      return prepare ? new Promise((resolve) => setTimeout(resolve, prepare)) : undefined
    },
    remove: () => log.push(`remove @${at()}`),
  }
  return { view, log }
}

const { full, short, still } = TIMELINES

test('ends naturally at its final frame when the app was ready before', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view })
  vi.advanceTimersByTime(300)
  ident.ready()
  await vi.advanceTimersByTimeAsync(full.final + full.exit)
  expect(log).toEqual([
    'play full @0',
    `exit ${full.exit} @${full.final}`,
    `remove @${full.final + full.exit}`,
  ])
  expect(await ident.done).toBe('natural')
})

test('holds the final frame for a slow app and hands off when it is ready', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view })
  vi.advanceTimersByTime(1800)
  expect(log).toEqual(['play full @0'])
  ident.ready()
  expect(log.at(-1)).toBe(`exit ${full.exit} @1800`)
  await vi.advanceTimersByTimeAsync(full.exit)
  expect(await ident.done).toBe('natural')
})

test('never stays longer than the hard cap', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view })
  await vi.advanceTimersByTimeAsync(HARD_CAP + full.exit)
  expect(log.slice(1)).toEqual([
    `exit ${full.exit} cap @${HARD_CAP}`,
    `remove @${HARD_CAP + full.exit}`,
  ])
  expect(await ident.done).toBe('cap')
  // later calls change nothing
  ident.ready()
  ident.skip()
  expect(log).toHaveLength(3)
})

test('a tap skips at once with the short fade, even before the app is ready', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view })
  vi.advanceTimersByTime(200)
  ident.skip()
  ident.skip()
  await vi.advanceTimersByTimeAsync(SKIP_FADE)
  expect(log).toEqual(['play full @0', `exit ${SKIP_FADE} skip @200`, `remove @${200 + SKIP_FADE}`])
  expect(await ident.done).toBe('skip')
  // the natural end does not fire afterwards
  ident.ready()
  await vi.advanceTimersByTimeAsync(HARD_CAP)
  expect(log).toHaveLength(3)
})

test('the timers run on the clock of the picture, which started a while ago (a slow device)', async () => {
  // boot.ts waited for the animations' start: they have played 16 ms by now
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view, played: 16 })
  vi.advanceTimersByTime(full.final - 17)
  ident.ready()
  expect(log).toEqual(['play full @0'])
  vi.advanceTimersByTime(1)
  expect(log.at(-1)).toBe(`exit ${full.exit} @${full.final - 16}`)
  await vi.advanceTimersByTimeAsync(full.exit)
  expect(await ident.done).toBe('natural')
  // shorten() too; the hard cap counts from the call
  const late = fakeView()
  const second = createIdent({ mode: 'full', view: late.view, ready: true, played: 100 })
  second.shorten()
  vi.advanceTimersByTime(short.final - 100)
  expect(late.log.slice(1)).toEqual([
    `play still @${short.final - 100}`,
    `exit ${full.exit} short @${short.final - 100}`,
  ])
  const capped = fakeView()
  createIdent({ mode: 'full', view: capped.view, played: 100 })
  vi.advanceTimersByTime(HARD_CAP - 1)
  expect(capped.log).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(capped.log.at(-1)).toBe(`exit ${full.exit} cap @${HARD_CAP}`)
})

test('the short version (deep link, notification) ends after about half a second', async () => {
  const { view, log } = fakeView()
  createIdent({ mode: 'short', view, ready: true })
  await vi.advanceTimersByTimeAsync(short.final + short.exit)
  expect(log).toEqual([
    'play short @0',
    `exit ${short.exit} @${short.final}`,
    `remove @${short.final + short.exit}`,
  ])
  expect(short.final + short.exit).toBeLessThanOrEqual(600)
})

test('shorten() during the full version jumps to the final frame when the short one would end', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view, ready: true })
  vi.advanceTimersByTime(100)
  ident.shorten()
  vi.advanceTimersByTime(short.final - 100)
  expect(log.slice(1)).toEqual([
    `play still @${short.final}`,
    `exit ${full.exit} short @${short.final}`,
  ])
  await vi.advanceTimersByTimeAsync(full.exit)
  expect(await ident.done).toBe('short')
  // late (after the short end, e.g. iOS learns of the notification after loading the settings): final frame, out
  const late = fakeView()
  const second = createIdent({ mode: 'full', view: late.view, ready: true })
  vi.advanceTimersByTime(700)
  second.shorten()
  expect(late.log.slice(1)).toEqual(['play still @700', `exit ${full.exit} short @700`])
  // the app not ready yet: the final frame waits for it
  const slowApp = fakeView()
  const third = createIdent({ mode: 'full', view: slowApp.view })
  vi.advanceTimersByTime(500)
  third.shorten()
  expect(slowApp.log.at(-1)).toBe('play still @500')
  vi.advanceTimersByTime(100)
  third.ready()
  expect(slowApp.log.at(-1)).toBe(`exit ${full.exit} short @600`)
})

test('shorten() leaves the short and the still version alone', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'short', view, ready: true })
  ident.shorten()
  await vi.advanceTimersByTimeAsync(short.final + short.exit)
  expect(log).toEqual([
    'play short @0',
    `exit ${short.exit} @${short.final}`,
    `remove @${short.final + short.exit}`,
  ])
})

test('slow motion stretches every time, the hard cap too', async () => {
  const { view, log } = fakeView()
  const ident = createIdent({ mode: 'full', view, ready: true, scale: 8 })
  await vi.advanceTimersByTimeAsync(8 * (full.final + full.exit))
  expect(log).toEqual([
    'play full @0',
    `exit ${8 * full.exit} @${8 * full.final}`,
    `remove @${8 * (full.final + full.exit)}`,
  ])
  expect(await ident.done).toBe('natural')
  const capped = fakeView()
  createIdent({ mode: 'full', view: capped.view, scale: 8 })
  vi.advanceTimersByTime(8 * HARD_CAP - 1)
  expect(capped.log).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(capped.log.at(-1)).toBe(`exit ${8 * full.exit} cap @${8 * HARD_CAP}`)
})

test('reduced motion: final frame, fade after ~350 ms', async () => {
  expect(chooseMode({ reducedMotion: true, launchedFromLink: true })).toBe('still')
  const { view, log } = fakeView()
  createIdent({ mode: 'still', view, ready: true })
  await vi.advanceTimersByTimeAsync(still.final + still.exit)
  expect(log).toEqual(['play still @0', `exit ${still.exit} @350`, `remove @${350 + still.exit}`])
})

test('the full version ends within the planned 1.0 to 1.2 s', () => {
  expect(full.final + full.exit).toBeGreaterThanOrEqual(1000)
  expect(full.final + full.exit).toBeLessThanOrEqual(1250)
  // every cut and letter is done by the final frame
  for (const { t, d } of full.cuts) expect(t + d).toBeLessThanOrEqual(full.final)
  expect(full.letters.t + 5 * full.letters.step + full.letters.d).toBeLessThanOrEqual(full.final)
})

test('plays on cold starts only', () => {
  const cold = { forced: false, disabled: false, automated: false, reload: false, seen: false }
  expect(shouldPlay(cold)).toBe(true)
  expect(shouldPlay({ ...cold, reload: true })).toBe(false)
  expect(shouldPlay({ ...cold, seen: true })).toBe(false)
  expect(shouldPlay({ ...cold, automated: true })).toBe(false)
  expect(shouldPlay({ ...cold, disabled: true })).toBe(false)
  // ?ident: the ident's own e2e tests
  expect(shouldPlay({ ...cold, automated: true, seen: true, forced: true })).toBe(true)
  expect(shouldPlay({ ...cold, forced: true, disabled: true })).toBe(false)
})

test('a deep link or notification launch gets the short version', () => {
  expect(chooseMode({ reducedMotion: false, launchedFromLink: true })).toBe('short')
  expect(chooseMode({ reducedMotion: false, launchedFromLink: false })).toBe('full')
})

test('the stylesheet failsafe never fires during the waits or the ident, only when the script is gone', () => {
  const margin = 500
  // before the start: counted from the first paint, longer than the longest wait
  expect(SPLASH_WAIT + APP_WAIT + FRAME_WAIT + LAUNCH_WAIT + margin).toBeLessThan(FAILSAFE)
  expect(FIRST_FRAME_WAIT + LAUNCH_WAIT + margin).toBeLessThan(FAILSAFE)
  // re-armed with the first mode class: longer than the waits after it and the longest ident (the hard cap bounds
  // the reveal too)
  // hard cap plus its fade; before it the wait for the animations' start, or the warm-up (which needs none after)
  for (const tl of Object.values(TIMELINES))
    expect(Math.max(FRAME_WAIT + WARM_WAIT, START_WAIT) + HARD_CAP + tl.exit + margin).toBeLessThan(
      FAILSAFE,
    )
})

test('the fade may wait for the app below (exit() returns when it starts), removal follows the fade', async () => {
  const { view, log } = fakeView(300)
  const ident = createIdent({ mode: 'full', view, ready: true })
  await vi.advanceTimersByTimeAsync(full.final + 300 + full.exit)
  expect(log).toEqual([
    'play full @0',
    `exit ${full.exit} @${full.final}`,
    `remove @${full.final + 300 + full.exit}`,
  ])
  expect(await ident.done).toBe('natural')
})

test('the hard cap bounds the wait before the fade too', async () => {
  // the app gets ready late: what is left of the cap is the view's budget, a view that takes longer is cut
  const { view: fake, log } = fakeView(5000)
  const budgets: number[] = []
  const view: IdentView = {
    ...fake,
    exit: (ms, reason, budget) => {
      budgets.push(budget)
      return fake.exit(ms, reason, budget)
    },
  }
  const ident = createIdent({ mode: 'full', view })
  vi.advanceTimersByTime(HARD_CAP - 200)
  ident.ready()
  expect(budgets).toEqual([200])
  await vi.advanceTimersByTimeAsync(200 + full.exit)
  expect(log.at(-1)).toBe(`remove @${HARD_CAP + full.exit}`)
  expect(await ident.done).toBe('natural')
})

test('a view that throws or rejects in exit() still ends the ident', async () => {
  for (const exit of [
    () => {
      throw new Error('broken')
    },
    () => Promise.reject(new Error('broken')),
  ]) {
    const removed: number[] = []
    const ident = createIdent({
      mode: 'full',
      ready: true,
      view: { play: () => {}, exit, remove: () => removed.push(1) },
    })
    await vi.advanceTimersByTimeAsync(full.final + full.exit)
    expect(removed).toEqual([1])
    expect(await ident.done).toBe('natural')
  }
})
