import type { GestureName } from './looks.ts'

/**
 * full: the app's gesture. still: the sign stands, then fades; for reduced motion and for a launch from a link or a
 * notification, which should get out of the way.
 */
export type Mode = 'full' | 'still'

/** ms of each gesture from its first moving frame until the app is free */
export const LENGTH: Record<GestureName, number> = { stone: 1420, radau: 1760 }
/** Stone: the sign hits the ground */
export const STONE_HIT = 440
/** Radau: the wall drops out of the picture */
export const RADAU_DROP = 1330

/** still: the sign stands this long, then fades */
export const STILL = 250
export const STILL_FADE = 200
/** a tap fades the ident out this fast */
export const SKIP_FADE = 120

/*
 * Waits before the gesture (boot.ts), real time. The sign stands meanwhile, the same picture as the native splash,
 * and a tap ends any wait at once.
 */
/** Android: the native splash has gone at the latest this long after the boot script */
export const SPLASH_WAIT = 2500
/** the app's first screen: the gesture opens onto it, and its start would hold back the frames */
export const READY_WAIT = 3000
/** two painted frames */
export const FRAME_WAIT = 200
/** the launch info (link, notification, Android's ringer) */
export const LAUNCH_WAIT = 150
/** the app's first raster, below the standing sign */
export const SETTLE_WAIT = 800
/** a frame that comes late moves the gesture on by this much at most, so no part of it is skipped */
export const LONGEST_FRAME = 40
/** late frames hold the gesture up by this much in all; after that it keeps to real time, so it always ends */
export const SLACK = 1000

/**
 * The stylesheet's own failsafe: it hides the overlay and lets taps through this long after the page shows it, should
 * the boot script never run. Once it runs, FAILSAFE_RUNNING counts from there, longer than all waits and a gesture.
 */
export const FAILSAFE = 5000
export const FAILSAFE_RUNNING = 11_000
