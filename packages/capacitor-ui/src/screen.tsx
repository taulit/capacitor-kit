import { useCanGoBack } from '@tanstack/react-router'
import { Navbar, NavbarBackLink, Page } from 'konsta/react'
import { useLayoutEffect, useRef, useState, type ReactNode, type UIEvent } from 'react'
import { tv } from 'tailwind-variants'
import { useStackBack } from '@taulit/capacitor-navigation'
import { useSlots, useUiTheme, type ComponentConfig } from './config.tsx'

/** One page in the stack: navbar with back link (when there is something to go back to) and content. */
const theme = tv({
  slots: { base: '', navbar: '', title: '' },
  variants: { theme: { ios: {}, material: {} } },
})

type Slot = 'base' | 'navbar' | 'title'

/** Global options of this component in ui.config.ts (`components.screen`). */
export type ScreenConfig = ComponentConfig<Slot, Record<string, never>>

type Props = {
  title: string
  /** Label of the back link (shown on iOS). */
  backText: string
  ui?: Partial<Record<Slot, string>>
  /** Actions on the right of the navbar. */
  right?: ReactNode
  /** iOS large title that shrinks into the bar on scroll (top level pages). */
  large?: boolean
  children: ReactNode
}

/**
 * iOS bar material (blur over a translucent page color, hairline), as UIKit shows it once content is under a bar.
 * Also used by the tab bar.
 */
export const barMaterial =
  'bg-ios-light-surface/80 backdrop-blur-xl backdrop-saturate-150 dark:bg-ios-dark-surface/80'

/** Scroll offset from which content is under the navbar (a large title first collapses into the bar). */
const UNDER = { large: 52, small: 1 }

/**
 * Bar layout. iOS: a grid like UIKit's: the side items take their own width in two equal columns, so the title is
 * centered whenever it fits and otherwise takes what is left, truncated; it never runs under the back link or the
 * actions. Material: the title starts after the back link and truncates before the actions. Both: a gap below the
 * bar (`pb-2`), so content at rest never touches the buttons and content scrolled under the bar is cut below them.
 */
const bar = {
  ios: {
    inner: 'grid! grid-cols-[1fr_auto_1fr] gap-x-3',
    left: 'col-start-1 row-start-1 me-0 justify-self-start whitespace-nowrap',
    title: 'col-start-2 row-start-1 min-w-0 truncate text-center first:mx-0',
    right: 'col-start-3 row-start-1 ms-0 justify-self-end whitespace-nowrap',
  },
  material: {
    inner: '',
    left: 'shrink-0',
    title: 'min-w-0 truncate',
    right: 'shrink-0',
  },
}

/** Large title pages (tab roots): the actions are plain icons, no glass pill, so only the tab bar's "+" stands out. */
const plainRight =
  'bg-transparent! shadow-none! backdrop-blur-none! dark:bg-transparent! dark:shadow-none!'

/**
 * iOS: whether the back text has to give way to the title (UIKit shows only the chevron then). Measured from the
 * natural widths (the text keeps its width while hidden), so the answer never flips back and forth; it runs again
 * only when the bar, the actions or the title change size, never per frame.
 */
function useCompactBack(enabled: boolean, title: string, backText: string) {
  const navbar = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const nav = navbar.current
    const titleEl = nav?.querySelector<HTMLElement>('.ui-navbar-title')
    const inner = titleEl?.parentElement
    // no title or no back text: nothing to make room for (a new language's back text measures again)
    if (!enabled || !title || !backText || !nav || !titleEl || !inner) return () => {}
    const measure = () => {
      const label = text.current
      const left = label?.closest<HTMLElement>('.ui-navbar-left')
      if (!label || !left) return
      const right = nav.querySelector<HTMLElement>('.ui-navbar-right')
      const style = getComputedStyle(inner)
      const width =
        inner.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const gap = parseFloat(style.columnGap) || 0
      const leftFull = left.offsetWidth - label.offsetWidth + label.scrollWidth
      // three grid columns, two gaps, also when the right one is empty
      const need = leftFull + titleEl.scrollWidth + (right?.offsetWidth ?? 0) + 2 * gap
      setCompact(need > width)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(inner)
    const right = nav.querySelector('.ui-navbar-right')
    if (right) observer.observe(right)
    const left = text.current?.closest('.ui-navbar-left')
    if (left) observer.observe(left)
    // the display font may arrive after the first layout and widen the title
    void document.fonts.ready.then(measure)
    return () => observer.disconnect()
  }, [enabled, title, backText])
  return { navbar, text, compact }
}

export function Screen({ title, backText, ui, right, large, children }: Props) {
  const back = useStackBack()
  const canGoBack = useCanGoBack()
  const { cls } = useSlots('screen', theme, {}, ui)
  const ios = useUiTheme() === 'ios'
  const layout = bar[ios ? 'ios' : 'material']
  // the back text: iOS only (Material shows the arrow)
  const showText = ios && canGoBack
  const { navbar, text, compact } = useCompactBack(showText, title, backText)
  // the bar's material shows once content scrolls under it (one state change per crossing, not per frame)
  const [under, setUnder] = useState(false)
  const onScroll = (e: UIEvent<HTMLElement>) => {
    const next = e.currentTarget.scrollTop >= (large ? UNDER.large : UNDER.small)
    if (next !== under) setUnder(next)
  }
  return (
    <Page className={cls('base')} onScroll={onScroll}>
      <Navbar
        ref={navbar}
        // iOS: the material covers the bar and the gap below it (Konsta's fade reaches 16 px below) and fades in
        colors={{ bgIos: barMaterial }}
        bgClassName={
          ios
            ? `h-[calc(max(16px,var(--k-safe-area-top))+52px)]! shadow-[0_0.5px_0_rgb(0_0_0/0.18)] transition-opacity duration-200 dark:shadow-[0_0.5px_0_rgb(255_255_255/0.15)] ${under ? 'opacity-100' : 'opacity-0'}`
            : undefined
        }
        className={`pb-2 ${cls('navbar')}`}
        centerTitle={false}
        innerClassName={layout.inner}
        leftClassName={`ui-navbar-left ${layout.left}`}
        rightClassName={`ui-navbar-right ${layout.right} ${large ? plainRight : ''}`}
        titleClassName={`ui-navbar-title ${layout.title} ${cls('title')}`}
        title={title}
        large={large}
        transparent={large}
        // the large title takes the title slot's classes too (display font)
        titleLargeFontSizeIos={`text-[34px] ${cls('title')}`}
        titleLargeFontSizeMaterial={`text-[28px] ${cls('title')}`}
        right={right}
        left={
          canGoBack && (
            // data-stack-back: the stack counts taps on this spot during a running pop as another back
            <NavbarBackLink data-stack-back onClick={back} aria-label={backText}>
              {showText && (
                <span
                  ref={text}
                  data-back-text
                  aria-hidden
                  className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin] duration-200 ${compact ? '-ms-1 max-w-0 opacity-0' : 'max-w-[50vw] opacity-100'}`}
                >
                  {backText}
                </span>
              )}
            </NavbarBackLink>
          )
        }
      />
      {children}
    </Page>
  )
}
