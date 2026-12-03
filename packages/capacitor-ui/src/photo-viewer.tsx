import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useCloseOnBack } from '@taulit/capacitor-navigation'

/**
 * Fullscreen photo viewer: black, swipe sideways between photos, pinch and double tap to zoom, pan while zoomed,
 * swipe down or the close button (or back, Escape) to dismiss; a tap shows or hides the controls.
 *
 * Every gesture frame only writes `transform`/`opacity` on the elements (no React state, no layout); React renders
 * again only when the photo or the controls change. The page itself never zooms (no-zoom.ts): this element takes all
 * touches (`touch-action: none`) and zooms its photo with a transform. Rendered into <body>, outside the page stack,
 * so the stack's edge swipe never starts under it.
 *
 * A modal dialog for assistive technology: focus moves in on open, stays inside (Tab cycles), and returns to the
 * opener on close; previous/next buttons appear when focused, the counter is announced.
 */

type Photo = { src: string; alt?: string }

type Props = {
  photos: Photo[]
  /** The photo to open with. */
  start: number
  /** Called after the closing animation with the photo shown last. */
  onClose: (index: number) => void
  texts: {
    close: string
    previous: string
    next: string
    photoOf: (p: { index: number; count: number }) => string
  }
}

const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.5
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const CLOSE_MS = 200
/** Movement under this is a tap, over it a drag (px). */
const SLOP = 8
/** Overscroll past an edge follows the finger at this rate. */
const RUBBER = 0.35
/** A release counts as a fling only when the finger still moved this recently (ms), as in the stack's swipe. */
const FLING_WINDOW = 100
/** Fling speed (px/ms). */
const FLING = 0.4

type Point = { x: number; y: number }
type Gesture = {
  mode?: 'page' | 'pan' | 'dismiss' | 'pinch' | 'none'
  start: Point
  startTime: number
  /** zoom offset at the start of a pan, without the rubber band (see `unrubber`) */
  from: Point
  /** pinch: start distance, scale and the photo point under the fingers' midpoint */
  distance: number
  scale: number
  anchor: Point
  /** recent movement for the release velocity (px/ms) */
  last: Point
  lastTime: number
  velocity: Point
  moved: Point
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const size = () => ({ w: window.innerWidth, h: window.innerHeight })
const transition = (el: HTMLElement, on: boolean, ms = 280) => {
  el.style.transition = on ? `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}` : 'none'
}
/** Beyond the bounds the photo follows the finger with resistance. */
const rubber = (value: number, limit: number) =>
  value > limit
    ? limit + (value - limit) * RUBBER
    : value < -limit
      ? -limit + (value + limit) * RUBBER
      : value
/** The finger offset that `rubber` turns into `value`, so a pan can start where a pinch left the photo. */
const unrubber = (value: number, limit: number) =>
  value > limit
    ? limit + (value - limit) / RUBBER
    : value < -limit
      ? -limit + (value + limit) / RUBBER
      : value
/** A safe area inset (Android's native insets for WebViews without env()). */
const inset = (side: 'top' | 'bottom' | 'left' | 'right') =>
  `max(env(safe-area-inset-${side}, 0px), var(--safe-area-inset-${side}, 0px))`
const chevron = (d: string) => (
  <svg
    viewBox="0 0 24 24"
    className="size-6"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
)
const focusable = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('button:not([disabled])')].filter(
    (el) => !el.closest('[inert]'),
  )

export function PhotoViewer({ photos, start, onClose, texts }: Props) {
  const lastIndex = Math.max(0, photos.length - 1)
  const [indexState, setIndex] = useState(start)
  // the photos may shrink while the viewer is open (a photo deleted elsewhere)
  const index = Math.min(indexState, lastIndex)
  const [controls, setControls] = useState(true)
  const [closing, setClosing] = useState(false)
  const current = useRef(index)
  const closingRef = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const frames = useRef<(HTMLDivElement | null)[]>([])
  const images = useRef<(HTMLImageElement | null)[]>([])
  // zoom of the current photo: translate (from the center) and scale
  const zoom = useRef({ x: 0, y: 0, s: 1 })
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const lastTap = useRef<{ at: Point; time: number } | null>(null)
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const placeStrip = (dx: number, animate: boolean) => {
    const el = strip.current
    if (!el) return
    transition(el, animate)
    el.style.transform = `translate3d(${-current.current * size().w + dx}px, 0, 0)`
  }
  const placeZoom = (animate: boolean) => {
    const img = images.current[current.current]
    if (!img) return
    const { x, y, s } = zoom.current
    transition(img, animate)
    img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`
  }
  const placeDismiss = (dy: number, animate: boolean) => {
    const frame = frames.current[current.current]
    const { h } = size()
    const progress = Math.min(1, Math.max(0, dy) / h)
    if (frame) {
      transition(frame, animate)
      frame.style.transform = `translate3d(0, ${dy}px, 0) scale(${1 - progress * 0.25})`
    }
    if (backdrop.current) {
      transition(backdrop.current, animate)
      backdrop.current.style.opacity = String(1 - Math.min(1, progress * 2.5))
    }
  }

  /** How far the zoomed photo may move from the center: half of what overhangs the screen. */
  const bounds = (s: number) => {
    const { w, h } = size()
    const img = images.current[current.current]
    const nw = img?.naturalWidth || w
    const nh = img?.naturalHeight || h
    const fit = Math.min(w / nw, h / nh)
    return {
      x: Math.max(0, (nw * fit * s - w) / 2),
      y: Math.max(0, (nh * fit * s - h) / 2),
    }
  }
  const clampZoom = () => {
    const z = zoom.current
    if (z.s <= 1) {
      zoom.current = { x: 0, y: 0, s: 1 }
      return
    }
    if (z.s > MAX_SCALE) z.s = MAX_SCALE
    const b = bounds(z.s)
    z.x = Math.min(b.x, Math.max(-b.x, z.x))
    z.y = Math.min(b.y, Math.max(-b.y, z.y))
  }
  /** Everything back to rest: strip on the current photo, no dismiss drag, zoom within its bounds. */
  const settle = () => {
    placeStrip(0, true)
    placeDismiss(0, true)
    clampZoom()
    placeZoom(true)
  }

  const close = () => {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    clearTimeout(tapTimer.current)
    const el = root.current
    if (el) {
      transition(el, true, CLOSE_MS)
      el.style.opacity = '0'
    }
    closeTimer.current = setTimeout(() => onClose(current.current), CLOSE_MS)
  }

  const go = (next: number) => {
    const target = Math.max(0, Math.min(lastIndex, next))
    if (target !== current.current) {
      // the photo we leave goes back to its full view
      zoom.current = { x: 0, y: 0, s: 1 }
      placeZoom(false)
      current.current = target
      setIndex(target)
    }
    placeStrip(0, true)
  }

  useCloseOnBack(!closing, close)

  // the latest handlers for the listeners registered once below
  const handlers = useRef({ close, go })
  useLayoutEffect(() => {
    handlers.current = { close, go }
    // a shrunken photo list: the strip follows the clamped photo
    if (current.current !== index) {
      current.current = index
      placeStrip(0, false)
    }
  })

  // fade in, focus inside; on unmount the timers stop and focus returns to the opener
  useLayoutEffect(() => {
    placeStrip(0, false)
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButton.current?.focus({ preventScroll: true })
    const el = root.current
    if (!el) return () => {}
    el.style.opacity = '0'
    const frame = requestAnimationFrame(() => {
      transition(el, true, CLOSE_MS)
      el.style.opacity = '1'
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(tapTimer.current)
      clearTimeout(closeTimer.current)
      opener?.focus({ preventScroll: true })
    }
    // oxlint-disable-next-line react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps
  }, [])
  // hiding the controls takes focus from the close button (inert): the dialog itself keeps it
  useEffect(() => {
    const active = document.activeElement
    if (!controls && (!active || active === document.body))
      root.current?.focus({ preventScroll: true })
  }, [controls])
  // keyboard (Escape, arrows); keep the strip in place when the window changes size
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handlers.current.close()
      else if (e.key === 'ArrowRight') handlers.current.go(current.current + 1)
      else if (e.key === 'ArrowLeft') handlers.current.go(current.current - 1)
    }
    const onResize = () => {
      zoom.current = { x: 0, y: 0, s: 1 }
      const img = images.current[current.current]
      if (img) img.style.transform = ''
      const el = strip.current
      if (el) el.style.transform = `translate3d(${-current.current * size().w}px, 0, 0)`
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  /** Tab stays inside the dialog; hidden controls come back first, so there is always something to focus. */
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !root.current) return
    if (!controls) setControls(true)
    const items = focusable(root.current)
    if (items.length === 0) {
      e.preventDefault()
      requestAnimationFrame(() => closeButton.current?.focus())
      return
    }
    const first = items[0]!
    const last = items[items.length - 1]!
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const center = (p: Point) => {
    const { w, h } = size()
    return { x: p.x - w / 2, y: p.y - h / 2 }
  }

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()] as [Point, Point]
    const mid = center({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    const z = zoom.current
    const g = gesture.current
    if (!g) return
    // a page or dismiss drag in progress gives way to the pinch
    if (g.mode === 'page') placeStrip(0, true)
    if (g.mode === 'dismiss') placeDismiss(0, true)
    g.mode = 'pinch'
    g.distance = Math.max(1, distance(a, b))
    g.scale = z.s
    g.anchor = { x: (mid.x - z.x) / z.s, y: (mid.y - z.y) / z.s }
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (closingRef.current || (e.target as Element).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, p)
    if (pointers.current.size === 1) {
      gesture.current = {
        start: p,
        startTime: e.timeStamp,
        from: { x: zoom.current.x, y: zoom.current.y },
        distance: 0,
        scale: 1,
        anchor: { x: 0, y: 0 },
        last: p,
        lastTime: e.timeStamp,
        velocity: { x: 0, y: 0 },
        moved: { x: 0, y: 0 },
      }
    } else if (pointers.current.size === 2) startPinch()
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || !pointers.current.has(e.pointerId)) return
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, p)
    const dt = e.timeStamp - g.lastTime
    if (dt > 0) {
      // smoothed, so one late event does not decide the release
      g.velocity = {
        x: g.velocity.x * 0.4 + ((p.x - g.last.x) / dt) * 0.6,
        y: g.velocity.y * 0.4 + ((p.y - g.last.y) / dt) * 0.6,
      }
      g.last = p
      g.lastTime = e.timeStamp
    }
    const z = zoom.current

    if (g.mode === 'pinch') {
      if (pointers.current.size < 2) return
      const [a, b] = [...pointers.current.values()] as [Point, Point]
      const mid = center({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      const raw = (g.scale * distance(a, b)) / g.distance
      // past the limits the scale follows with resistance
      z.s =
        raw > MAX_SCALE ? MAX_SCALE + (raw - MAX_SCALE) * 0.2 : raw < 1 ? 1 - (1 - raw) * 0.5 : raw
      // the offset gets the same rubber band as a pan, so a finger lifting continues without a jump
      const bound = bounds(z.s)
      z.x = rubber(mid.x - z.s * g.anchor.x, bound.x)
      z.y = rubber(mid.y - z.s * g.anchor.y, bound.y)
      placeZoom(false)
      return
    }

    const dx = p.x - g.start.x
    const dy = p.y - g.start.y
    g.moved = { x: dx, y: dy }
    if (!g.mode) {
      if (Math.hypot(dx, dy) < SLOP) return
      if (z.s > 1.01) g.mode = 'pan'
      else if (Math.abs(dx) > Math.abs(dy)) g.mode = photos.length > 1 ? 'page' : 'none'
      else g.mode = dy > 0 ? 'dismiss' : 'none'
    }
    if (g.mode === 'page') {
      const atEdge = (current.current === 0 && dx > 0) || (current.current === lastIndex && dx < 0)
      placeStrip(atEdge ? dx * RUBBER : dx, false)
    } else if (g.mode === 'pan') {
      const b = bounds(z.s)
      z.x = rubber(g.from.x + dx, b.x)
      z.y = rubber(g.from.y + dy, b.y)
      placeZoom(false)
    } else if (g.mode === 'dismiss') placeDismiss(dy, false)
  }

  const onTap = (p: Point, time: number) => {
    const prev = lastTap.current
    if (prev && time - prev.time < 300 && distance(prev.at, p) < 30) {
      lastTap.current = null
      clearTimeout(tapTimer.current)
      const z = zoom.current
      if (z.s > 1.01) zoom.current = { x: 0, y: 0, s: 1 }
      else {
        // the tapped point stays under the finger
        const c = center(p)
        zoom.current = {
          s: DOUBLE_TAP_SCALE,
          x: c.x - DOUBLE_TAP_SCALE * ((c.x - z.x) / z.s),
          y: c.y - DOUBLE_TAP_SCALE * ((c.y - z.y) / z.s),
        }
        clampZoom()
      }
      placeZoom(true)
      return
    }
    lastTap.current = { at: p, time }
    // a single tap toggles the controls once it is clear no second tap follows
    tapTimer.current = setTimeout(() => setControls((c) => !c), 300)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!pointers.current.delete(e.pointerId) || !g) return
    if (g.mode === 'pinch') {
      if (pointers.current.size === 1) {
        // one finger stays: it pans on from where the photo is, the rubber band included
        const rest = [...pointers.current.values()][0]!
        const z = zoom.current
        const b = bounds(z.s)
        g.mode = z.s > 1.01 ? 'pan' : 'none'
        g.start = rest
        g.from = { x: unrubber(z.x, b.x), y: unrubber(z.y, b.y) }
        return
      }
      if (pointers.current.size > 1) {
        startPinch()
        return
      }
      gesture.current = null
      clampZoom()
      placeZoom(true)
      return
    }
    if (pointers.current.size > 0) return
    gesture.current = null
    // the system took the touch (a scroll, a notification): back to rest, nothing commits
    if (e.type === 'pointercancel') {
      settle()
      return
    }
    const { w, h } = size()
    const v = e.timeStamp - g.lastTime < FLING_WINDOW ? g.velocity : { x: 0, y: 0 }
    if (!g.mode && e.timeStamp - g.startTime < 350) {
      onTap({ x: e.clientX, y: e.clientY }, e.timeStamp)
    } else if (g.mode === 'page') {
      // +1: the next photo. A fling decides; one against the drag cancels it.
      const dragged = g.moved.x < -w * 0.2 ? 1 : g.moved.x > w * 0.2 ? -1 : 0
      const flung = v.x < -FLING ? 1 : v.x > FLING ? -1 : 0
      const step = flung === 0 ? dragged : dragged === 0 || dragged === flung ? flung : 0
      if (step === 0) placeStrip(0, true)
      else go(current.current + step)
    } else if (g.mode === 'pan' || g.mode === 'none') {
      // also after a pinch whose fingers lifted one by one
      clampZoom()
      placeZoom(true)
    } else if (g.mode === 'dismiss') {
      const commit = (g.moved.y > h * 0.15 || v.y > 0.5) && v.y > -FLING
      if (commit) {
        // keep sliding down while it fades out
        placeDismiss(h * 0.6, true)
        close()
      } else placeDismiss(0, true)
    }
  }

  const count = photos.length
  const label = texts.photoOf({ index: index + 1, count })
  const hidden = !controls || closing
  const sideButton =
    'pointer-events-none absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white opacity-0 backdrop-blur-md focus-visible:pointer-events-auto focus-visible:opacity-100'

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal
      aria-label={label}
      tabIndex={-1}
      className="fixed inset-0 z-[100] touch-none overflow-hidden outline-none select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <div ref={backdrop} className="absolute inset-0 bg-black" />
      <div ref={strip} className="absolute inset-0 flex will-change-transform">
        {photos.map((photo, i) => {
          // only the photo shown and its neighbours load and decode
          const near = Math.abs(i - index) <= 1
          return (
            <div
              key={`${i}:${photo.src}`}
              ref={(el) => {
                frames.current[i] = el
              }}
              className="h-full w-screen shrink-0 overflow-hidden"
              aria-hidden={i !== index}
            >
              <img
                ref={(el) => {
                  images.current[i] = el
                }}
                src={near ? photo.src : undefined}
                alt={photo.alt ?? ''}
                draggable={false}
                decoding="async"
                className="h-full w-full object-contain will-change-transform"
              />
            </div>
          )
        })}
      </div>
      <div
        inert={hidden}
        className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pb-3 text-white transition-opacity duration-200 ${hidden ? 'opacity-0' : 'opacity-100'}`}
        style={{
          paddingTop: `calc(${inset('top')} + 8px)`,
          paddingLeft: `calc(${inset('left')} + 16px)`,
          paddingRight: `calc(${inset('right')} + 16px)`,
          background: 'linear-gradient(rgb(0 0 0 / 0.45), transparent)',
        }}
      >
        <button
          ref={closeButton}
          type="button"
          aria-label={texts.close}
          onClick={close}
          className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white/15 backdrop-blur-md active:bg-white/30"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </button>
        {count > 1 && (
          <span
            aria-live="polite"
            aria-label={label}
            className="rounded-full bg-white/15 px-3 py-1 text-[15px] font-medium tabular-nums backdrop-blur-md"
          >
            {index + 1} / {count}
          </span>
        )}
        <span className="size-11" aria-hidden />
      </div>
      {count > 1 && (
        // for keyboards and screen readers: invisible until focused, never in the way of a swipe
        <div inert={closing}>
          <button
            type="button"
            aria-label={texts.previous}
            disabled={index === 0}
            onClick={() => go(current.current - 1)}
            className={sideButton}
            style={{ left: `calc(${inset('left')} + 12px)` }}
          >
            {chevron('M15 5l-7 7 7 7')}
          </button>
          <button
            type="button"
            aria-label={texts.next}
            disabled={index === lastIndex}
            onClick={() => go(current.current + 1)}
            className={sideButton}
            style={{ right: `calc(${inset('right')} + 12px)` }}
          >
            {chevron('M9 5l7 7-7 7')}
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}
