import { within } from './pacing.ts'
import { HARD_CAP, SKIP_FADE, TIMELINES, type Mode } from './timeline.ts'

/** What the controller drives: the DOM (boot.ts) and the sound, replaced by fakes in the tests. */
export type IdentView = {
  /** start the animation of this mode (`still`: jump to the final frame) */
  play(mode: Mode): void
  /**
   * fade out within `ms` (the app is shown below); may first get the app's frame ready below the still overlay, for
   * `budget` ms at most (what is left of the hard cap), and return when the fade starts
   */
  exit(ms: number, reason: EndReason, budget: number): Promise<void> | void
  /** the fade is over: remove the overlay */
  remove(): void
}

type Options = {
  mode: Mode
  view: IdentView
  /** the app has rendered already (replays) */
  ready?: boolean
  /** time stretch: 8 plays it at 1/8 speed (slow motion replay) */
  scale?: number
  /**
   * how far the picture has played already (ms on its clock): its animations started before the controller, which
   * runs its timers from their actual start, so picture and timers share one clock
   */
  played?: number
}

/** Why the ident ended: at its final frame, the hard cap, a tap, or cut short by `shorten()`. */
export type EndReason = 'natural' | 'cap' | 'skip' | 'short'

/**
 * The ident's life: it plays until its final frame, then waits for the app (`ready()`) and hands off; a slow app
 * gets the final frame held up to HARD_CAP. A tap (`skip()`) ends it at once, `shorten()` (late notice of a deep link
 * or notification launch) cuts it short. Never waits for anything else (sound, native calls).
 */
export function createIdent({
  mode,
  view,
  ready: appReady = false,
  scale = 1,
  played = 0,
}: Options) {
  const timeline = TIMELINES[mode]
  const timers: ReturnType<typeof setTimeout>[] = []
  const start = Date.now()
  /** the zero of the picture's clock */
  const begun = start - played
  let finalReached = false
  /** shorten() jumped to the final frame */
  let cut = false
  let ended: EndReason | undefined
  let resolveDone!: (reason: EndReason) => void
  const done = new Promise<EndReason>((resolve) => {
    resolveDone = resolve
  })

  const end = (reason: EndReason, fade: number) => {
    if (ended) return
    ended = reason
    for (const timer of timers) clearTimeout(timer)
    // the hard cap also bounds the view's preparation before the fade
    const budget = Math.max(0, HARD_CAP * scale - (Date.now() - start))
    const after = () =>
      setTimeout(() => {
        view.remove()
        resolveDone(reason)
      }, fade)
    let fading: Promise<void> | void = undefined
    try {
      fading = view.exit(fade, reason, budget)
    } catch {
      // a broken view must not keep the ident (and the app's inert state) forever
    }
    void within(Promise.resolve(fading), fading ? budget : 0).then(after)
  }
  const maybeEnd = () => {
    if (finalReached && appReady) end(cut ? 'short' : 'natural', timeline.exit * scale)
  }
  const reachFinal = () => {
    finalReached = true
    maybeEnd()
  }
  /** shorten(): the final frame at once instead of breaking off mid-stroke */
  const jump = () => {
    view.play('still')
    reachFinal()
  }

  view.play(mode)
  timers.push(
    setTimeout(reachFinal, timeline.final * scale - played),
    // counted from the call, which comes once the picture runs (boot.ts: START_WAIT at most)
    setTimeout(() => end('cap', timeline.exit * scale), HARD_CAP * scale),
  )

  return {
    done,
    /** The app has rendered its first frame. */
    ready() {
      appReady = true
      maybeEnd()
    },
    /** A tap: out at once. */
    skip() {
      end('skip', SKIP_FADE)
    },
    /**
     * Launched from a link or notification after all: end when the short version would (at once when that is past),
     * jumping to the final frame instead of breaking off mid-stroke.
     */
    shorten() {
      if (mode !== 'full' || ended || finalReached || cut) return
      cut = true
      const left = TIMELINES.short.final * scale - (Date.now() - begun)
      if (left <= 0) jump()
      else timers.push(setTimeout(jump, left))
    },
  }
}

export type Ident = ReturnType<typeof createIdent>

type LaunchEnv = {
  /** `?ident` in the URL: play even under test automation (the ident's own e2e tests) */
  forced: boolean
  /** `?noident` */
  disabled: boolean
  /** navigator.webdriver: Playwright and other automation */
  automated: boolean
  /** the page was reloaded (WebView reload, live update reload) */
  reload: boolean
  /** sessionStorage says this WebView showed the ident already (recreated or re-navigated page) */
  seen: boolean
}

/** Whether this page load is a cold start that gets the ident. */
export function shouldPlay(env: LaunchEnv) {
  if (env.disabled) return false
  if (env.forced) return true
  return !env.automated && !env.reload && !env.seen
}

/** Which version plays. */
export function chooseMode({
  reducedMotion,
  launchedFromLink,
}: {
  reducedMotion: boolean
  launchedFromLink: boolean
}): Mode {
  if (reducedMotion) return 'still'
  return launchedFromLink ? 'short' : 'full'
}
