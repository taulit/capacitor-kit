/**
 * The ident's runtime: a tiny classic script that vite-plugin.ts inlines into index.html right after the overlay's
 * markup, so it runs before the first paint, long before the app's bundle. It decides whether this page load is a
 * cold start, sizes the overlay, hands off from the native splash, plays picture and sound and gets out of the way.
 * The app talks to it through `window.taulitIdent` (index.ts).
 *
 * Native calls go straight through Capacitor's bridge (`Capacitor.nativePromise`, injected before any page script),
 * because @capacitor/core is not loaded yet.
 */
import { chooseMode, createIdent, shouldPlay, type Ident, type IdentView } from './controller.ts'
import { NATIVE_UNIT } from './geometry.ts'
import { IDENT_ID } from './markup.ts'
import { frames, settle, warmUp, within } from './pacing.ts'
import { cues, openSound, type Sound } from './sound.ts'
import {
  APP_WAIT,
  FIRST_FRAME_WAIT,
  FRAME_WAIT,
  HOLD,
  LAUNCH_WAIT,
  REVEAL_WAIT,
  SKIP_FADE,
  SPLASH_WAIT,
  START_WAIT,
  WARM_WAIT,
} from './timeline.ts'

export type IdentApi = {
  /** an ident covers the app right now */
  active: boolean
  /** the app has rendered: the ident may hand off */
  ready(): void
  /** launched from a notification after all: cut it short */
  shorten(): void
  /** play it again (replay from the dev tools); `slow`: at 1/8 speed, without sound, to check it frame by frame */
  replay(options?: Replay): void
  /** called when `active` changes */
  subscribe(listener: () => void): () => void
}

type Replay = { short?: boolean; slow?: boolean }

type Bridge = {
  isNativePlatform?(): boolean
  getPlatform?(): string
  nativePromise?(plugin: string, method: string, options?: object): Promise<unknown>
}

declare global {
  interface Window {
    taulitIdent?: IdentApi
  }
}

/** set once the ident played in this WebView: reloads and re-created pages skip it */
const SEEN = 'taulit-ident'
/** slow motion replay: this many times slower */
const SLOW = 8

// Capacitor injects its bridge before any page script; read locally, its own types stay @capacitor/core's
const cap = (window as { Capacitor?: Bridge }).Capacitor
const android = cap?.getPlatform?.() === 'android'
const native = <T>(plugin: string, method: string, options: object = {}) =>
  cap?.isNativePlatform?.() && cap.nativePromise
    ? (cap.nativePromise(plugin, method, options) as Promise<T>)
    : Promise.reject(new Error('not native'))
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const frame = (callback: () => void) => void requestAnimationFrame(callback)
/** Full size: the mark ~58 % of the width, smaller when the height is short, capped for tablets. */
function size(el: HTMLElement) {
  const unit = Math.max(
    NATIVE_UNIT,
    Math.min((0.58 * innerWidth) / 112, (0.4 * innerHeight) / 111, 2.6),
  )
  el.style.setProperty('--u', `${unit}px`)
  el.style.setProperty('--s0', String(NATIVE_UNIT / unit))
}

/** the app's own frames (Android: not drawn while the ident covers them, see `cover`) */
function reveal(on: boolean, root = document.getElementById('root')) {
  if (android && root) root.style.visibility = on ? '' : 'hidden'
}

/**
 * The app below is out of reach (VoiceOver, TalkBack, focus) while the ident covers it. On Android it is not drawn
 * either: its first raster (a few hundred ms on a slow device) would hold back the ident's frames.
 */
function cover(on: boolean) {
  const root = document.getElementById('root')
  if (root) {
    reveal(!on, root)
    if (on) root.setAttribute('inert', '')
    else root.removeAttribute('inert')
  } else if (on) {
    // the boot script runs before #root is parsed
    document.addEventListener('DOMContentLoaded', () => cover(!!window.taulitIdent?.active), {
      once: true,
    })
  }
}

type Launch = { sound: boolean; push: boolean }

/**
 * Android keeps its splash, which blocks all drawing, until the WebView can draw this page's first frame; the call
 * returns once the splash is gone (TaulitNativePlugin.identHandoff). Made at once, with the ident or without (also
 * when a page lacks the overlay), so the splash never waits for its timeout. The native side posts its visual state
 * request after this task, so it covers the overlay's sizing below.
 */
const splashGone = android ? native('TaulitNative', 'identHandoff') : Promise.resolve()
const first = document.getElementById(IDENT_ID)
if (first) {
  try {
    boot(first)
  } catch {
    // never leave the overlay over the app (the stylesheet also hides it after a few seconds)
    first.remove()
  }
}

function boot(overlay: HTMLElement) {
  const listeners = new Set<() => void>()
  let current: Ident | undefined
  let appReady = false
  let rendered!: () => void
  /** the app's first screen is committed (`ready()`) */
  const appRendered = new Promise<void>((resolve) => (rendered = resolve))

  const setActive = (active: boolean) => {
    api.active = active
    cover(active)
    for (const listener of listeners) listener()
  }

  async function run(el: HTMLElement, replay: Replay | undefined) {
    if (!el.isConnected) document.body.prepend(el)
    size(el)
    const resize = () => size(el)
    addEventListener('resize', resize)
    setActive(true)
    try {
      await play(el, replay)
    } catch {
      // something below threw: the app must never stay covered
      el.remove()
    } finally {
      removeEventListener('resize', resize)
      setActive(false)
    }
  }

  async function play(el: HTMLElement, replay: Replay | undefined) {
    // light status bar icons on the dark ident; the app sets its own style when it is over (index.ts)
    native('SystemBars', 'setStyle', { style: 'DARK' }).catch(() => {})

    const slow = !!replay?.slow
    // slow motion stretches the CSS times (markup.ts) by the controller's scale: one clock for picture and timers
    const scale = slow ? SLOW : 1
    el.style.setProperty('--k', String(scale))
    // set in closures, so no narrowing to null here
    let sound = null as Sound | null
    let exiting = false
    let held = false
    let removing = false
    /** a tap: ends any wait at once (before the start, the warm-up, the reveal) */
    let skipRequested = false
    let tap!: () => void
    const tapped = new Promise<void>((resolve) => (tap = resolve))
    const remove = () => el.remove()
    const view: IdentView = {
      play(mode) {
        // set already by the warm-up: the running animations stay
        if (el.classList.contains(`ti-${mode}`)) return
        // `still` after a mode: the final frame at once (shorten), so drop the running animation
        el.classList.remove('ti-full', 'ti-short')
        el.classList.add(`ti-${mode}`)
      },
      exit(ms, reason, budget) {
        exiting = true
        reveal(true)
        const fade = () => {
          const skip = reason === 'skip' || skipRequested
          el.style.opacity = ''
          el.style.setProperty('--x', `${skip ? SKIP_FADE : ms}ms`)
          el.classList.add('ti-out')
          // the natural end lets the tail ring into the app; anything else must not play on over it
          if (reason !== 'natural' || skip) sound?.fade(skip ? 30 : ms)
        }
        // Android, the app ready: its first raster (it was not drawn so far) behind the still final frame, then a
        // smooth fade; a tap or the hard cap fade at once. Not quite opaque, the overlay no longer hides the app from
        // the compositor, which skips what an opaque layer covers.
        if (!android || reason === 'skip' || reason === 'cap' || skipRequested) return fade()
        el.style.opacity = '.999'
        return settle(frame, Math.min(REVEAL_WAIT, budget), tapped).then(fade)
      },
      remove() {
        removing = true
        // a finger still down stays on the overlay, so lifting it does not tap the app
        if (!held) remove()
        else setTimeout(remove, 1000)
      },
    }
    // the tap that skips must not reach the app: no click, no touch on what is below
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    el.addEventListener('click', (e) => e.stopPropagation())
    el.addEventListener('pointerdown', () => {
      held = true
      skipRequested = true
      tap()
      current?.skip()
    })
    const release = () => {
      held = false
      if (removing) remove()
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)

    try {
      // Android: notification launch and whether to sound (silent, Do Not Disturb); iOS: the silent switch mutes it
      const launch: Promise<Launch> = android
        ? native<Launch>('TaulitNative', 'identLaunch').catch(() => ({ sound: true, push: false }))
        : Promise.resolve({ sound: true, push: false })
      const link = replay
        ? Promise.resolve(!!replay.short)
        : Promise.all([
            launch,
            native<{ url?: string } | undefined>('App', 'getLaunchUrl').catch(() => undefined),
          ]).then(([info, url]) => info.push || !!url?.url)
      let launchInfo: Launch | undefined
      let fromLink: boolean | undefined
      /** set once the ident plays: starts its sound on the ident's clock */
      let startSound: (() => void) | undefined
      void launch.then((info) => {
        launchInfo = info
        if (!info.sound || slow || exiting || skipRequested) return
        // the audio output opens while the first frame stands still: on Android it stalls the UI thread, and with it
        // the WebView's drawing, for up to ~0.7 s on a slow device (measured on an emulator)
        sound ??= openSound()
        // the answer came after the start (Android ringer): sound from where the ident is, not for a notification
        if (startSound && !info.push) startSound()
      })
      void link.then((value) => (fromLink = value))
      // the clock starts only once the first frame (= the native splash) is on screen and the splash is gone, so
      // nothing plays unseen below it; then the launch info gets its own budget
      if (!replay) await Promise.race([shown, tapped])
      await Promise.race([Promise.all([launch, link]), wait(LAUNCH_WAIT), tapped])

      const mode = chooseMode({
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        launchedFromLink: !!fromLink,
      })
      /** how far the picture has played when the controller starts (its timers run on the picture's clock) */
      let played = 0
      if (mode !== 'still' && el.getAnimations) {
        // Android: the warm-up (pacing.ts) rasters the animations' layers before the clock runs; the hold (`--h`)
        // delays every animation: they exist, waiting in their first frame
        const warm = android && !replay && !skipRequested
        if (warm) el.classList.add('ti-hold')
        el.classList.add(`ti-${mode}`)
        /** the picture's animations (not the overlay's own failsafe), in tree order: the grow first */
        const animations = () =>
          el
            .getAnimations({ subtree: true })
            .filter((a) => (a.effect as KeyframeEffect).target !== el)
        if (warm) await warmUp(animations, frame, HOLD, WARM_WAIT, tapped)
        // The animations start with the next frame that gets their style done, on a slow device well after the
        // class is set (a slow CI runner: 176 ms): the controller waits for their start (all start together), so its
        // hand-off never comes before the final frame; START_WAIT at most (no frames), a tap ends the wait. After
        // the warm-up they run already (seeked to the hold, which `% HOLD` takes off): no further wait.
        const grow = animations()[0]!
        await Promise.race([
          within(
            grow.ready.then(() => (played = +grow.currentTime! % HOLD)),
            warm ? 0 : START_WAIT,
          ),
          tapped,
        ])
      }
      const created = createIdent({ mode, view, ready: appReady || !!replay, scale, played })
      current = created
      // the sound runs on the picture's clock too
      const started = Date.now() - played
      startSound = () => {
        if (exiting || slow) return
        sound ??= openSound()
        sound?.play(cues(mode), Date.now() - started)
      }
      if (skipRequested) created.skip()
      else if (launchInfo?.sound) startSound()
      // the launch info came too late for the start: the short version now
      if (fromLink === undefined)
        void link.then((late) => {
          if (late) created.shorten()
        })
      await created.done
      if (current === created) current = undefined
    } finally {
      sound?.release()
    }
  }

  const api: IdentApi = {
    active: false,
    ready() {
      appReady = true
      rendered()
      current?.ready()
    },
    shorten() {
      current?.shorten()
    },
    replay(options = {}) {
      if (api.active) return
      // the first frame again: the markup is never changed below the overlay, only its own class and style
      const el = overlay.cloneNode(true) as HTMLElement
      el.removeAttribute('class')
      el.removeAttribute('style')
      void run(el, options)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  window.taulitIdent = api

  const query = new URLSearchParams(location.search)
  let seen = false
  try {
    seen = sessionStorage.getItem(SEEN) === '1'
    sessionStorage.setItem(SEEN, '1')
  } catch {}
  const navigation = performance.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined
  const cold = shouldPlay({
    forced: query.has('ident'),
    disabled: query.has('noident'),
    automated: navigator.webdriver,
    reload: navigation?.type === 'reload',
    seen,
  })

  // The first frame is on screen. Android: the splash is gone, then the app's first screen (its start stalls the
  // WebView's frames, which would freeze the cuts while their clock runs on; a slow app gets APP_WAIT, it is hidden
  // below the overlay anyway), then two painted frames. iOS animates in Core Animation, out of the page's reach:
  // two frames, as before.
  const shown = android
    ? within(splashGone, SPLASH_WAIT)
        .then(() => within(appRendered, APP_WAIT))
        .then(() => frames(frame, 2, FRAME_WAIT))
    : frames(frame, 2, FIRST_FRAME_WAIT)
  if (cold) void run(overlay, undefined)
  else overlay.remove()
}
