import type { ReactNode } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/** A short message in a tinted box: hints, errors, confirmations. */
const theme = tv({
  slots: { base: 'mx-4 my-4 rounded-2xl px-4 py-3 text-sm leading-snug' },
  variants: {
    color: {
      neutral: { base: 'bg-black/5 dark:bg-white/10' },
      error: { base: 'bg-red-500/10 text-red-700 dark:text-red-300' },
      success: { base: 'bg-green-600/10 text-green-800 dark:text-green-300' },
    },
    theme: { ios: {}, material: {} },
  },
  defaultVariants: { color: 'neutral' },
})

type Variants = { color?: 'neutral' | 'error' | 'success' }

/** Global options of this component in ui.config.ts (`components.notice`). */
export type NoticeConfig = ComponentConfig<'base', Variants>

export function Notice({
  color,
  ui,
  children,
}: Variants & { ui?: { base?: string }; children: ReactNode }) {
  const { cls } = useSlots('notice', theme, { color }, ui)
  return (
    <div role={color === 'error' ? 'alert' : undefined} className={cls('base')}>
      {children}
    </div>
  )
}
