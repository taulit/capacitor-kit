/**
 * When everything happens, in ms from the start of the ident. The CSS (markup.ts), the sounds (sound.ts) and the
 * state machine (controller.ts) all read these numbers, so picture and sound stay in sync.
 */

export type Mode = 'full' | 'short' | 'still'

type Cut = { t: number; d: number }

export type Timeline = {
  /** the mark grows from the native splash size to its full size */
  grow: number
  /** guide hairlines (start of each line); empty: none */
  scores: number[]
  /** stroke cuts in the order of geometry.PIECES */
  cuts: Cut[]
  /** letters: first start, step between letters, duration of each */
  letters: { t: number; step: number; d: number }
  /** the final frame is complete */
  final: number
  /** natural hand-off fade into the app */
  exit: number
}

const FULL: Timeline = {
  grow: 240,
  scores: [0, 40, 80, 30],
  cuts: [
    { t: 170, d: 180 }, // top bar
    { t: 310, d: 110 }, // left notch
    { t: 340, d: 110 }, // right notch
    { t: 400, d: 150 }, // crossbar
    { t: 520, d: 150 }, // stem, driven down: lands at 670
  ],
  letters: { t: 640, step: 38, d: 130 },
  final: 1000,
  exit: 220,
}

/** Launch from a deep link or a notification: the mark appears, one quick cut, out. */
const SHORT: Timeline = {
  grow: 140,
  scores: [],
  cuts: [
    { t: 60, d: 90 },
    { t: 100, d: 70 },
    { t: 110, d: 70 },
    { t: 130, d: 80 },
    { t: 170, d: 100 },
  ],
  letters: { t: 240, step: 14, d: 90 },
  final: 420,
  exit: 140,
}

/** prefers-reduced-motion: the final frame at once, then a fade. */
const STILL: Timeline = { ...FULL, final: 350, exit: 200 }

export const TIMELINES: Record<Mode, Timeline> = { full: FULL, short: SHORT, still: STILL }

/** a tap fades the ident out this fast */
export const SKIP_FADE = 120
/** never longer than this, even when the app is slow to start */
export const HARD_CAP = 3000
/*
 * Waits before the start (boot.ts), real time, never slowed down. The ident's clock starts only once its first frame
 * is on screen, and a tap ends any wait at once.
 */
/** Android: the native splash has gone (TaulitNativePlugin.identHandoff) at the latest this long after the boot script */
export const SPLASH_WAIT = 2500
/** Android: then the app's first screen (its start stalls an Android WebView's frames) gets this long at most */
export const APP_WAIT = 1000
/** then two painted frames, this long at most (Android; iOS and the web: FIRST_FRAME_WAIT) */
export const FRAME_WAIT = 200
export const FIRST_FRAME_WAIT = 120
/**
 * How long the start then waits for the launch info (deep link, notification, Android ringer mode); the native calls
 * start at boot. Later answers still shorten the ident or start its sound.
 */
export const LAUNCH_WAIT = 150
/**
 * The controller and its timers start when the animations really do (their `ready`, a frame or more after the mode
 * class, much later on a slow device), so picture and timers share one clock; this long at most (no frames).
 */
export const START_WAIT = 500
/**
 * Android: the warm-up before the start (pacing.ts) lasts this long at most (plus FRAME_WAIT for its first frame);
 * it ends as soon as frames come on time. Its animations wait behind a delay of HOLD (markup.ts `--h`).
 */
export const WARM_WAIT = 800
export const HOLD = 999_000
/**
 * Android: the app's first frame below the still final frame gets this long at most before the fade starts, never
 * past the hard cap.
 */
export const REVEAL_WAIT = 800
/**
 * The stylesheet's own failsafe (markup.ts): it hides the overlay and lets taps through this long after the page
 * shows it, and again this long after a mode class is set (re-armed then, so a long wait for the splash does not cut
 * the ident). Longer than any wait plus ident: SPLASH_WAIT + APP_WAIT + FRAME_WAIT + LAUNCH_WAIT before; the
 * warm-up (FRAME_WAIT + WARM_WAIT) or START_WAIT, HARD_CAP (the reveal included) and the fade after.
 */
export const FAILSAFE = 5000

/** When the stem lands (impact, stone chips). */
export const impactAt = (tl: Timeline) => {
  const stem = tl.cuts[4]!
  return stem.t + stem.d
}
