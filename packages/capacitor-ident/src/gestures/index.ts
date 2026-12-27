import type { GestureName } from '../looks.ts'
import type { Stage } from './draw.ts'
import { radau } from './radau.ts'
import { stone } from './stone.ts'

/**
 * Draws the gesture at `t` ms onto a cleared canvas whose origin is the middle of the screen. What it leaves
 * transparent shows the app. At 0 it is the sign as on the native splash, from LENGTH on nothing.
 */
export const GESTURES: Record<GestureName, (stage: Stage, t: number) => void> = { stone, radau }
