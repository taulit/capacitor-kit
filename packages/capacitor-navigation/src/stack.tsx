/**
 * Native-style page stack on top of TanStack Router: pages slide in, iOS edge swipe and Android predictive back drag
 * the page along, covered pages stay mounted (state, scroll) and keep showing *their* params.
 *
 * Every stack entry renders <Outlet /> under its own router context. The top entry gets the live router; covered or
 * leaving entries get a proxy router whose `stores` are frozen when they get covered (on `onBeforeNavigate`). The stack
 * follows the history index (`__TSR_index`) on `onResolved`: higher = push, lower = pop (also `go(-n)`), equal = replace.
 *
 * Reads router internals (`router.stores`), so @tanstack/react-router is pinned in the catalog; e2e/stack.e2e.ts
 * covers the behaviour. Spamming must stay instant: never block input during transitions.
 *
 * Tab roots: an app with tabs switches them by replacing the root entry (no animation). `rootBack` tells the stack
 * where Android back goes on a root page (another tab root, e.g. the first tab) instead of leaving the app, and
 * `popToRoot` returns to the root entry from any depth and then shows a given root page.
 */
// Listeners are registered once and read all state through refs, so effect dependencies are intentionally incomplete.
/* oxlint-disable react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies */
import {
  Outlet,
  RouterContextProvider,
  useRouter,
  useRouterState,
  type AnyRouter,
} from '@tanstack/react-router'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { platform, TaulitNative } from '@taulit/capacitor-native'

type Frozen = AnyRouter
type Entry = { key: number; index: number; frozen?: Frozen }

const PARALLAX = 0.3
const DIM = 0.12
const EDGE = 24
const easeOut = (t: number) => 1 - (1 - t) ** 3

const constStore = <T,>(value: T) => ({ get: () => value, subscribe: () => ({ unsubscribe() {} }) })

/** Snapshot of the router's reactive stores; everything else (routes, options, methods) is inherited. */
function freeze(router: AnyRouter): Frozen {
  const live = router.stores
  const byRoute = new Map<string, ReturnType<typeof constStore>>()
  for (const [id, store] of live.byRoute) byRoute.set(id, constStore(store.get()))
  const stores = Object.create(live, {
    status: { value: constStore(live.status.get()) },
    location: { value: constStore(live.location.get()) },
    resolvedLocation: { value: constStore(live.resolvedLocation.get()) },
    ids: { value: constStore(live.ids.get()) },
    matches: { value: constStore(live.matches.get()) },
    __store: { value: constStore(live.__store.get()) },
    byRoute: { value: byRoute },
    getMatchStore: { value: (id: string) => byRoute.get(id) ?? constStore(undefined) },
  })
  return Object.create(router, { stores: { value: stores } })
}

type StackApi = {
  back: () => void
  /** Pops every page above the root entry (animated like a back), then replaces the root with `to` if it differs. */
  popToRoot: (to: string) => void
}
const StackContext = createContext<StackApi>({ back: () => {}, popToRoot: () => {} })
/** Back the way the stack animates it (use this for back buttons instead of router.history.back()). */
export const useStackBack = () => useContext(StackContext).back
/** Back to the root entry from any depth, showing the root page `to` (e.g. the first tab after saving). */
export const usePopToRoot = () => useContext(StackContext).popToRoot

const TopContext = createContext(true)
export const useOnTop = () => useContext(TopContext)
const RootEntryContext = createContext(true)
/**
 * Whether this page is the stack's root entry. A tab root path can also be pushed (the collection of one place,
 * `/?place=`): only the root entry is a tab page with the tab bar.
 */
export const useIsRootEntry = () => useContext(RootEntryContext)

/** Open overlays that close on back before the stack pops (the photo viewer); the last opened closes first. */
const overlays = { open: [] as { close: () => void }[], changed: () => {} }

/** While `opened`, Android back (key or gesture) calls `close` instead of popping the page. */
export function useCloseOnBack(opened: boolean, close: () => void) {
  const onTop = useOnTop()
  const latest = useRef(close)
  useLayoutEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!opened || !onTop) return () => {}
    const entry = { close: () => latest.current() }
    overlays.open.push(entry)
    overlays.changed()
    return () => {
      overlays.open.splice(overlays.open.indexOf(entry), 1)
      overlays.changed()
    }
  }, [opened, onTop])
}

const thaw = (e: Entry): Entry => ({ ...e, frozen: undefined })

/** The stack is never empty: the root page is always entry 0. */
const last = <T,>(list: T[]): T => list[list.length - 1]!

const historyIndex = (router: AnyRouter) =>
  (router.stores.location.get().state as { __TSR_index?: number }).__TSR_index ?? 0

type Props = {
  /**
   * Android back on the root entry: the path to replace the root with (e.g. the first tab), or undefined to leave the
   * app as usual.
   */
  rootBack?: (pathname: string) => string | undefined
}

export function Stack({ rootBack }: Props) {
  const router = useRouter()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const rootBackRef = useRef(rootBack)
  useLayoutEffect(() => {
    rootBackRef.current = rootBack
  }, [rootBack])
  /** popToRoot: the root page to show once the pages above it are gone. */
  const pendingRoot = useRef<string | null>(null)
  const [entries, setEntries] = useState<Entry[]>(() => [{ key: 0, index: historyIndex(router) }])
  const entriesRef = useRef(entries)
  // first layout effect: everything below reads the committed entries
  useLayoutEffect(() => {
    entriesRef.current = entries
  }, [entries])
  const nextKey = useRef(1)
  const els = useRef(new Map<number, HTMLDivElement>())
  const progress = useRef(0) // 0 = top page fully shown, 1 = top page gone
  const anim = useRef<number | null>(null)
  const entering = useRef<number | null>(null)
  const poppedByGesture = useRef(false)
  // idle | gesture: finger/predictive back drags the page | popping: pop animation runs | awaiting: router is going back
  const phase = useRef<'idle' | 'gesture' | 'popping' | 'awaiting'>('idle')
  const queuedBacks = useRef(0)
  const departingKey = useRef<number | null>(null)

  const pair = () => {
    const list = entriesRef.current
    return {
      top: els.current.get(last(list).key),
      under: list.length > 1 ? els.current.get(list[list.length - 2]!.key) : undefined,
    }
  }

  const motion = useRef<MediaQueryList | null>(null)
  motion.current ??= matchMedia('(prefers-reduced-motion: reduce)')
  const place = (p: number) => {
    progress.current = p
    const { top, under } = pair()
    if (top) top.style.transform = `translate3d(${p * 100}%,0,0)`
    if (under) {
      // the page below shows: a see-through top page (a camera or scanner with the native preview behind the web
      // view) turns opaque until it rests again, or the page below shows through its hole
      if (top) {
        top.style.backgroundColor = '#000'
        top.style.visibility = 'visible'
      }
      under.style.visibility = 'visible'
      under.style.transform = `translate3d(${motion.current?.matches ? 0 : -(1 - p) * PARALLAX * 100}%,0,0)`
      const dim = under.lastElementChild as HTMLElement
      dim.style.opacity = String((1 - p) * DIM)
      // A transparent layer above a scroller can still force Android WebView hit testing onto the main thread.
      dim.style.visibility = p < 1 ? 'inherit' : ''
    }
  }

  /** Pages below the moving pair stay hidden and reset, even when an earlier animation was cut short. */
  const hideBelowPair = () => {
    for (const e of entriesRef.current.slice(0, -2)) {
      const el = els.current.get(e.key)
      if (!el || el.style.visibility === 'hidden') continue
      el.style.visibility = 'hidden'
      el.style.transform = ''
      el.style.backgroundColor = ''
      const dim = el.lastElementChild as HTMLElement
      dim.style.opacity = '0'
      dim.style.visibility = ''
    }
  }

  const stopAnim = () => {
    if (anim.current) cancelAnimationFrame(anim.current)
    anim.current = null
  }

  const tween = (to: number, done?: () => void) => {
    stopAnim()
    hideBelowPair()
    const from = progress.current
    // Keep direct manipulation, skip the automatic slide and spring when motion is reduced.
    if (motion.current?.matches) {
      place(to)
      done?.()
      return
    }
    const duration = 120 + 300 * Math.abs(to - from)
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      place(from + (to - from) * easeOut(t))
      if (t < 1) anim.current = requestAnimationFrame(step)
      else {
        stopAnim()
        done?.()
      }
    }
    anim.current = requestAnimationFrame(step)
  }

  /** At rest: the page below hides again and the top page may be see-through again. */
  const settle = () => {
    const { top, under } = pair()
    if (under) under.style.visibility = 'hidden'
    if (top) top.style.backgroundColor = ''
  }

  /** Spring the top page back and hide the one below again. */
  const springBack = () => tween(0, settle)

  /** Gesture finished: the top page is already off screen, now let the router go back. */
  const backAfterGesture = () => {
    phase.current = 'awaiting'
    poppedByGesture.current = true
    router.history.back()
  }

  /** One back press. Pressing again while a pop runs finishes that pop at once and queues the next one. */
  const back = () => {
    if (phase.current === 'popping') {
      stopAnim()
      place(1)
      backAfterGesture()
      queuedBacks.current++
      return
    }
    if (phase.current === 'awaiting') {
      queuedBacks.current++
      return
    }
    if (entriesRef.current.length < 2) return
    phase.current = 'popping'
    tween(1, backAfterGesture)
  }

  const replaceRoot = (to: string) => {
    if (router.state.location.pathname !== to) void router.navigate({ to, replace: true })
  }

  const popToRoot = (to: string) => {
    const list = entriesRef.current
    const depth = historyIndex(router) - list[0]!.index
    if (depth <= 0 || phase.current !== 'idle') {
      if (depth <= 0) replaceRoot(to)
      return
    }
    pendingRoot.current = to
    router.history.go(-depth)
  }

  // Router → stack. Freeze everything before the router publishes new matches, sync the stack once resolved.
  useEffect(() => {
    const unsubs = [
      router.subscribe('onBeforeNavigate', () => {
        flushSync(() =>
          setEntries((list) => list.map((e) => (e.frozen ? e : { ...e, frozen: freeze(router) }))),
        )
      }),
      router.subscribe('onResolved', () => {
        const index = historyIndex(router)
        const list = entriesRef.current
        const top = last(list)

        if (index > top.index) {
          // push; a page still leaving from a programmatic back is dropped right away
          const key = nextKey.current++
          entering.current = key
          if (departingKey.current !== null) stopAnim()
          setEntries([...list.filter((e) => e.key !== departingKey.current), { key, index }])
          departingKey.current = null
        } else if (index === top.index) {
          // replace (or reload of the same entry)
          setEntries([...list.slice(0, -1), thaw(top)])
        } else {
          // pop, possibly several levels (history.go(-n))
          const keep = list.filter((e) => e.index < index)
          const target = list.find((e) => e.index === index)
          const under = target ? thaw(target) : { key: nextKey.current++, index }
          if (poppedByGesture.current) {
            poppedByGesture.current = false
            progress.current = 0
            phase.current = 'idle'
            setEntries([...keep, under])
            if (queuedBacks.current > 0) {
              queuedBacks.current--
              if (keep.length > 0) requestAnimationFrame(back)
              else queuedBacks.current = 0
            }
          } else {
            // programmatic back (browser back, history.go): drop pages in between and a page still leaving, animate the frozen top out
            stopAnim()
            const leaving = list.filter((e) => e.key !== departingKey.current)
            const current = last(leaving)
            departingKey.current = current.key
            progress.current = 0
            setEntries([...keep, under, current])
            requestAnimationFrame(() =>
              tween(1, () => {
                progress.current = 0
                departingKey.current = null
                setEntries((l) => l.filter((e) => e.key !== current.key))
                const to = pendingRoot.current
                pendingRoot.current = null
                if (to !== null) replaceRoot(to)
              }),
            )
          }
        }
      }),
    ]
    return () => unsubs.forEach((u) => u())
  }, [router])

  // Reset transforms of a page that became top again.
  useLayoutEffect(() => {
    const top = els.current.get(last(entries).key)
    if (top && progress.current === 0) {
      top.style.transform = ''
      top.style.backgroundColor = ''
      top.style.visibility = 'visible'
      const dim = top.lastElementChild as HTMLElement
      dim.style.opacity = '0'
      dim.style.visibility = ''
    }
  }, [entries])

  // Slide newly pushed pages in.
  useLayoutEffect(() => {
    const list = entries
    if (entering.current !== last(list).key) return
    entering.current = null
    place(1)
    tween(0, settle)
  }, [entries])

  // Android predictive back: only intercept while there is something to pop, or a root page has a back target.
  const depth = entries.length
  const rootTarget = depth === 1 ? rootBack?.(pathname) : undefined
  // an open overlay (useCloseOnBack) takes back first
  const [overlayCount, setOverlayCount] = useState(0)
  useEffect(() => {
    overlays.changed = () => setOverlayCount(overlays.open.length)
    overlays.changed()
    return () => {
      overlays.changed = () => {}
    }
  }, [])
  useEffect(() => {
    if (platform !== 'android') return
    void TaulitNative.setBackEnabled({
      enabled: overlayCount > 0 || depth > 1 || rootTarget !== undefined,
    })
  }, [depth, rootTarget, overlayCount])

  useEffect(() => {
    if (platform !== 'android') return () => {}
    const subs = [
      // A new gesture while a pop is still running must not pull the leaving page back in.
      TaulitNative.addListener('backStarted', () => {
        // on the root entry back replaces the page (rootBack) without a drag; an overlay closes without one
        if (overlays.open.length > 0) return
        if (phase.current !== 'idle' || entriesRef.current.length < 2) return
        stopAnim()
        hideBelowPair()
        phase.current = 'gesture'
        place(0)
      }),
      TaulitNative.addListener('backProgress', (e) => {
        if (phase.current === 'gesture') place(e.progress * 0.85)
      }),
      TaulitNative.addListener('backCancelled', () => {
        if (phase.current !== 'gesture') return
        phase.current = 'idle'
        springBack()
      }),
      // Also fires for the 3-button back key, without a preceding gesture.
      TaulitNative.addListener('backInvoked', () => {
        const overlay = overlays.open.at(-1)
        if (overlay && phase.current !== 'gesture') overlay.close()
        else if (phase.current === 'gesture') {
          phase.current = 'popping'
          tween(1, backAfterGesture)
        } else if (phase.current === 'idle' && entriesRef.current.length < 2) {
          const to = rootBackRef.current?.(router.state.location.pathname)
          if (to !== undefined) replaceRoot(to)
        } else back()
      }),
    ]
    return () => subs.forEach((s) => void s.then((h) => h.remove()))
  }, [])

  // iOS (and browser): swipe from the left edge. A new swipe during a running pop finishes that pop and takes the
  // next page; a swipe during a push catches the page where it is.
  const swipe = useRef<{
    width: number
    x: number
    y: number
    t: number
    lastX: number
    lastT: number
    from: number
    axis?: 'x' | 'y'
  } | null>(null)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = container.current!
    // Back taps during a pop land on the page below, which is inert: count them as back presses.
    const onClick = (e: MouseEvent) => {
      if (phase.current !== 'popping' && phase.current !== 'awaiting') return
      if ((e.target as Element).closest?.('[data-stack-back]')) return
      // Where the back link sits at rest: the leaving top page's link, minus how far that page has moved.
      const list = entriesRef.current
      const link = els.current.get(last(list).key)?.querySelector('[data-stack-back]')
      if (!link) return
      const r = link.getBoundingClientRect()
      const left = r.left - progress.current * el.clientWidth
      if (
        e.clientX < left ||
        e.clientX > left + r.width ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        return
      e.preventDefault()
      e.stopPropagation()
      back()
    }
    el.addEventListener('click', onClick, true)
    if (platform === 'android') return () => el.removeEventListener('click', onClick, true)

    const release = () => {
      // touched (and stopped) a page sliding in, but no horizontal swipe followed
      if (phase.current === 'idle' && progress.current !== 0) springBack()
    }
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]!
      if (t.clientX > EDGE || overlays.open.length > 0) return
      if (phase.current === 'popping') {
        stopAnim()
        place(1)
        backAfterGesture()
      } else if (phase.current === 'idle') {
        if (entriesRef.current.length < 2) return
        stopAnim()
        hideBelowPair()
      } else if (phase.current !== 'awaiting') return
      const from = phase.current === 'idle' ? progress.current : 0
      swipe.current = {
        width: Math.max(1, el.clientWidth),
        x: t.clientX,
        y: t.clientY,
        t: e.timeStamp,
        lastX: t.clientX,
        lastT: e.timeStamp,
        from,
      }
    }
    const onMove = (e: TouchEvent) => {
      const s = swipe.current
      if (!s) return
      const t = e.touches[0]!
      if (!s.axis) {
        if (Math.hypot(t.clientX - s.x, t.clientY - s.y) < 8) return
        s.axis = Math.abs(t.clientX - s.x) > Math.abs(t.clientY - s.y) ? 'x' : 'y'
      }
      if (s.axis === 'y') {
        swipe.current = null
        release()
        return
      }
      e.preventDefault()
      s.lastX = t.clientX
      s.lastT = e.timeStamp
      if (phase.current === 'awaiting') {
        // the router is still going back from the previous pop: start counting from here
        s.x = t.clientX
        s.t = e.timeStamp
        return
      }
      if (entriesRef.current.length < 2) {
        swipe.current = null
        return
      }
      phase.current = 'gesture'
      place(Math.max(0, Math.min(1, s.from + (t.clientX - s.x) / s.width)))
    }
    const onEnd = (e: TouchEvent) => {
      const s = swipe.current
      swipe.current = null
      if (!s) return
      if (phase.current !== 'gesture') {
        release()
        return
      }
      const velocity = (s.lastX - s.x) / Math.max(1, s.lastT - s.t)
      const recent = e.timeStamp - s.lastT < 100 ? velocity : 0
      if (progress.current > 0.4 || recent > 0.5) {
        phase.current = 'popping'
        tween(1, backAfterGesture)
      } else {
        phase.current = 'idle'
        springBack()
      }
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('click', onClick, true)
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  return (
    <StackContext.Provider value={{ back, popToRoot }}>
      <div ref={container} className="fixed inset-0 overflow-hidden bg-black">
        {entries.map((entry, i) => (
          <div
            key={entry.key}
            data-stack-index={entry.index}
            data-frozen={entry.frozen ? '' : undefined}
            ref={(el) => {
              if (el) els.current.set(entry.key, el)
              else els.current.delete(entry.key)
            }}
            inert={i < entries.length - 1}
            className="absolute inset-0 overflow-clip will-change-transform"
            style={{
              visibility: i < entries.length - 1 ? 'hidden' : undefined,
              boxShadow: i > 0 ? '0 0 24px rgba(0,0,0,.25)' : undefined,
            }}
          >
            <TopContext.Provider value={i === entries.length - 1}>
              <RootEntryContext.Provider value={i === 0}>
                <RouterContextProvider router={entry.frozen ?? router}>
                  <Outlet />
                </RouterContextProvider>
              </RootEntryContext.Provider>
            </TopContext.Provider>
            <div className="pointer-events-none invisible absolute inset-0 bg-black opacity-0" />
          </div>
        ))}
      </div>
    </StackContext.Provider>
  )
}
