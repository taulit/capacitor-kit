/**
 * The ident's runtime: a small classic script that vite-plugin.ts inlines into index.html right after the overlay's
 * markup, so it runs before the first paint, long before the app's bundle. It decides whether this page load is a
 * cold start, draws the sign, takes over from the native splash, waits for the app, plays the gesture and gets out of
 * the way. The app talks to it through `window.taulitIdent` (index.ts).
 *
 * Native calls go straight through Capacitor's bridge (`Capacitor.nativePromise`, injected before any page script),
 * because @capacitor/core is not loaded yet.
 */
import { GESTURES } from './gestures/index.ts'
import { chooseMode, shouldPlay } from './launch.ts'
import { LOOKS, type GestureName } from './looks.ts'
import { IDENT_ID } from './markup.ts'
import { advance, frames, settle, within } from './pacing.ts'
import { cues, openSound, type Sound } from './sound.ts'
import {
  FRAME_WAIT,
  LAUNCH_WAIT,
  LENGTH,
  LONGEST_FRAME,
  SLACK,
  READY_WAIT,
  SETTLE_WAIT,
  SKIP_FADE,
  SPLASH_WAIT,
  STILL,
  STILL_FADE,
} from './timeline.ts'

export type IdentApi = {
  /** an ident covers the app right now */
  active: boolean
  /** the app has rendered: the gesture may open onto it */
  ready(): void
  /** launched from a notification after all: no gesture, if it has not started */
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

/** Android: the app's own frames, not drawn while the sign waits: its first raster would hold back the splash */
function reveal(on: boolean, root = document.getElementById('root')) {
  if (android && root) root.style.visibility = on ? '' : 'hidden'
}

/** The app below is out of reach (VoiceOver, TalkBack, focus) while the ident covers it. */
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
 * Android keeps its splash, which blocks all drawing, until the WebView can draw the ident's first frame
 * (TaulitNativePlugin.identHandoff), and resolves this call once the splash is gone. It is made even when a page
 * lacks the overlay, or the splash would stay until its own timeout.
 */
const splashGone: Promise<unknown> = android
  ? native('TaulitNative', 'identHandoff').catch(() => undefined)
  : Promise.resolve()

function boot(overlay: HTMLElement) {
  const gesture = overlay.dataset.gesture as GestureName
  const listeners = new Set<() => void>()
  let rendered!: () => void
  /** the app's first screen is committed (`ready()`) */
  const appReady = new Promise<void>((resolve) => (rendered = resolve))
  /** a notification started the app after all (`shorten()`) */
  let fromPush = false

  const setActive = (active: boolean) => {
    api.active = active
    cover(active)
    for (const listener of listeners) listener()
  }

  async function run(el: HTMLElement, replay: Replay | undefined) {
    if (!el.isConnected) document.body.prepend(el)
    setActive(true)
    const cleanup: (() => void)[] = []
    try {
      await play(el, replay, cleanup)
    } catch {
      // something below threw: the app must never stay covered
    } finally {
      for (const clean of cleanup) clean()
      el.remove()
      setActive(false)
    }
  }

  async function play(el: HTMLElement, replay: Replay | undefined, cleanup: (() => void)[]) {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches
    const look = LOOKS[gesture][dark ? 'dark' : 'light']
    // the app sets its own style when the ident is over (index.ts)
    native('SystemBars', 'setStyle', { style: look.bars }).catch(() => {})

    const canvas = el.querySelector('canvas')!
    const ctx = canvas.getContext('2d')!
    let time = 0
    const draw = () => {
      // the picture is flat shapes: more than 2 px per point cost frames and show nothing
      const ratio = Math.min(devicePixelRatio || 1, 2)
      const [width, height] = [innerWidth, innerHeight]
      const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      ctx.clearRect(0, 0, w, h)
      ctx.setTransform(ratio, 0, 0, ratio, w / 2, h / 2)
      GESTURES[gesture]({ ctx, width, height, look }, time)
    }
    draw()
    el.classList.add('ti-run')
    addEventListener('resize', draw)
    cleanup.push(() => removeEventListener('resize', draw))

    // set in closures, so no narrowing to null here
    let sound = null as Sound | null
    cleanup.push(() => sound?.release())
    let skipped = false
    let tap!: () => void
    /** a tap ends any wait at once */
    const tapped = new Promise<void>((resolve) => (tap = resolve))
    let held = false
    let lifted!: () => void
    const lift = new Promise<void>((resolve) => (lifted = resolve))
    // the tap that skips must not reach the app: no click, no touch on what is below
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    el.addEventListener('click', (e) => e.stopPropagation())
    el.addEventListener('pointerdown', () => {
      held = true
      skipped = true
      tap()
    })
    const release = () => {
      held = false
      lifted()
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)

    const fade = async (ms: number) => {
      sound?.fade(ms)
      reveal(true)
      el.style.transition = `opacity ${ms}ms cubic-bezier(.4,0,1,1)`
      el.style.opacity = '0'
      await wait(ms)
      // a finger still down stays on the overlay, so lifting it does not tap the app
      if (held) await within(lift, 1000)
    }

    // Android: notification launch and whether to sound (silent, Do Not Disturb); iOS: the silent switch mutes it
    const launch: Promise<Launch> = android
      ? native<Launch>('TaulitNative', 'identLaunch').catch(() => ({ sound: true, push: false }))
      : Promise.resolve({ sound: true, push: false })
    let sounds = false
    let fromLink = !!replay?.short
    const link = replay
      ? Promise.resolve()
      : native<{ url?: string } | undefined>('App', 'getLaunchUrl').then(
          (url) => void (fromLink ||= !!url?.url),
          () => undefined,
        )
    const info = launch.then((it) => {
      sounds = it.sound && !replay?.slow && cues(gesture).length > 0
      fromLink ||= it.push
      // The audio output opens while the sign stands: on Android it stalls the UI thread, and with it the WebView's
      // drawing, for up to ~0.7 s on a slow device.
      if (sounds && !skipped) sound ??= openSound()
    })

    // the sign stands, as on the splash, until that is gone and the app's first screen is there
    if (!replay) {
      await Promise.race([within(splashGone, SPLASH_WAIT), tapped])
      await Promise.race([within(Promise.all([info, link]), LAUNCH_WAIT), tapped])
      await Promise.race([within(appReady, READY_WAIT), tapped])
    } else await within(info, LAUNCH_WAIT)
    if (skipped) {
      await fade(SKIP_FADE)
      return
    }
    // Not quite opaque, the overlay no longer hides the app from the compositor, which skips what an opaque layer
    // covers: the app's first raster happens behind the standing sign, not when the gesture opens onto it.
    el.style.opacity = '.999'
    reveal(true)
    await (android ? settle(frame, SETTLE_WAIT, tapped) : frames(frame, 2, FRAME_WAIT, tapped))
    if (skipped) {
      await fade(SKIP_FADE)
      return
    }

    const mode = chooseMode({
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      launchedFromLink: fromLink || fromPush,
    })
    el.classList.add(`ti-${mode}`)
    if (mode === 'still') {
      await Promise.race([wait(STILL), tapped])
      await fade(skipped ? SKIP_FADE : STILL_FADE)
      return
    }

    if (sounds) sound?.play(cues(gesture))
    const speed = replay?.slow ? 1 / SLOW : 1
    const length = LENGTH[gesture]
    await Promise.race([
      tapped,
      // frames stop when the app goes to the background: the timer ends it then
      wait(length / speed + 2000),
      new Promise<void>((resolve, reject) => {
        let last: number | undefined
        let behind = 0
        const step = (now: number) => {
          if (skipped) return
          const since = now - (last ?? now)
          const moved = advance(since, behind, LONGEST_FRAME, SLACK)
          behind += since - moved
          time += moved * speed
          last = now
          try {
            draw()
          } catch (error) {
            reject(error)
            return
          }
          if (time < length) requestAnimationFrame(step)
          else resolve()
        }
        requestAnimationFrame(step)
      }),
    ])
    if (skipped) await fade(SKIP_FADE)
  }

  const api: IdentApi = {
    active: false,
    ready: () => rendered(),
    shorten() {
      fromPush = true
    },
    replay(options = {}) {
      if (api.active) return
      fromPush = false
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
  if (cold) void run(overlay, undefined)
  else overlay.remove()
}

const first = document.getElementById(IDENT_ID)
if (first) {
  try {
    boot(first)
  } catch {
    // never leave the overlay over the app (the stylesheet also hides it after a few seconds)
    first.remove()
  }
}
