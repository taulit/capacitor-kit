/**
 * Waiting on frames, for the boot script (boot.ts): when the first frame is on screen, when an Android WebView draws
 * smoothly again. Every wait has a real timer too: without frames (Home pressed right
 * after the launch, screen off, a stalled UI thread) nothing may hang, and a tap (`until`) ends any wait at once.
 */

/** requestAnimationFrame, replaced in the tests */
export type Frame = (callback: () => void) => void

/** `promise`, or after `ms` at the latest (a rejection counts as settled) */
export const within = (promise: Promise<unknown>, ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
    promise.then(
      () => resolve(),
      () => resolve(),
    )
  })

/** After `count` frames (the frame before the last one was presented), `max` ms at the latest, or on `until`. */
export function frames(frame: Frame, count: number, max: number, until?: Promise<void>) {
  return new Promise<void>((resolve) => {
    let left = count
    const tick = () => (--left > 0 ? frame(tick) : resolve())
    frame(tick)
    setTimeout(resolve, max)
    void until?.then(resolve)
  })
}

/** a frame this late (ms since the one before) held back the screen */
const SLOW_FRAME = 50
/** frames in a row on time: the page draws smoothly again */
const SMOOTH = 4

/**
 * Once the page draws smoothly again (SMOOTH frames in a row on time, counted after the next two frames, as a style
 * change just made has its slow frame only once committed), `max` ms at the latest, or on `until`. An Android
 * WebView draws through the app's UI thread, so one slow frame (raster, shaders) holds back every frame.
 */
export function settle(frame: Frame, max: number, until?: Promise<void>) {
  return new Promise<void>((resolve) => {
    const start = performance.now()
    let last = start
    let smooth = -2
    const tick = () => {
      const now = performance.now()
      smooth = now - last < SLOW_FRAME ? smooth + 1 : Math.min(smooth, 0)
      last = now
      // past `max` the loop ends too (the timer resolved already)
      if (smooth < SMOOTH && now - start < max) frame(tick)
      else resolve()
    }
    frame(tick)
    setTimeout(resolve, max)
    void until?.then(resolve)
  })
}
