import { useSyncExternalStore } from 'react'
import type { IdentApi } from './boot.ts'

export type { IdentApi }

/**
 * The app's side of the ident: talks to the boot script (boot.ts) through `window.taulitIdent`. Everything is a no-op
 * where the ident is not inlined (e2e fixtures, unit tests).
 */

declare global {
  interface Window {
    /** set by the boot script while the page runs the ident (also in tests: `window.taulitIdent.replay()`) */
    taulitIdent?: IdentApi
  }
}

const api = () => window.taulitIdent

/** The app has rendered (call once its first screen is committed): the gesture opens onto it. */
export function identAppReady() {
  requestAnimationFrame(() => {
    const ident = api()
    if (ident) {
      ident.ready()
      return
    }
    // the boot script never ran or failed early (old WebView): its overlay must not cover the app
    document.getElementById('taulit-ident')?.remove()
    document.getElementById('root')?.removeAttribute('inert')
  })
}

/** Launched from a notification: the boot script could not know, leave out the gesture. */
export function shortenIdent() {
  api()?.shorten()
}

const subscribe = (listener: () => void) => api()?.subscribe(listener) ?? (() => {})

/** Whether the ident covers the app now; the status bar style waits for it. */
export const useIdentActive = () => useSyncExternalStore(subscribe, () => !!api()?.active)

/** Plays the ident again (a dev or kitchensink page); `slow`: at 1/8 speed without sound, to check it frame by frame. */
export function replayIdent(options: { short?: boolean; slow?: boolean } = {}) {
  api()?.replay(options)
}

/** The ident's timing, for an app's end to end tests. */
export { LENGTH, SPLASH_WAIT, type Mode } from './timeline.ts'
export type { GestureName } from './looks.ts'
