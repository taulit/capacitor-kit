import { expect, test } from 'vitest'
import { chooseMode, shouldPlay } from './launch.ts'
import {
  FAILSAFE_RUNNING,
  FRAME_WAIT,
  LAUNCH_WAIT,
  LENGTH,
  READY_WAIT,
  SETTLE_WAIT,
  SPLASH_WAIT,
} from './timeline.ts'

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

test('no gesture for a link, a notification or reduced motion', () => {
  expect(chooseMode({ reducedMotion: false, launchedFromLink: false })).toBe('full')
  expect(chooseMode({ reducedMotion: false, launchedFromLink: true })).toBe('still')
  expect(chooseMode({ reducedMotion: true, launchedFromLink: false })).toBe('still')
})

test('the running failsafe outlasts every wait and the longest gesture', () => {
  const waits = SPLASH_WAIT + LAUNCH_WAIT + READY_WAIT + Math.max(SETTLE_WAIT, FRAME_WAIT)
  // plus the timer that ends a gesture whose frames stopped
  expect(waits + Math.max(...Object.values(LENGTH)) + 2000).toBeLessThan(FAILSAFE_RUNNING)
})
