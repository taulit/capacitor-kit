/**
 * Waiting on frames, for the boot script (boot.ts): when the first frame is on screen, when an Android WebView draws
 * smoothly again, the warm-up before the start. Every wait has a real timer too: without frames (Home pressed right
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

type Seekable = { currentTime: CSSNumberish | null; playbackRate: number }

/**
 * Android warm-up: the first frames that really animate set up the compositor's layers and raster them at full
 * scale, which holds back the WebView's drawing (up to ~0.5 s on a slow device). The animations wait behind a delay
 * of `hold` (in their first frame); this runs them at 1/1000 speed, so the picture stays, until the page draws
 * smoothly (`settle`), then seeks them to their start. The caller starts its timers right after: one clock.
 */
export async function warmUp(
  animations: () => Seekable[],
  frame: Frame,
  hold: number,
  max: number,
  until?: Promise<void>,
) {
  const seek = (rate: number) => {
    for (const a of animations()) {
      a.playbackRate = rate
      a.currentTime = hold
    }
  }
  // the animations exist (a frame with the mode class), waiting behind the hold
  await frames(frame, 2, 200, until)
  seek(0.001)
  await settle(frame, max, until)
  seek(1)
}
