import { Button as KonstaButton } from 'konsta/react'
import type { ComponentProps } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/**
 * Slots: `base` (the button), `color` (background and text of the current variant; replaces Konsta's colors
 * instead of adding to them, so an override always wins).
 */
const theme = tv({
  slots: { base: 'font-medium', color: '' },
  variants: {
    variant: { solid: {}, soft: {}, outline: {}, ghost: {} },
    size: { sm: {}, md: {}, lg: {} },
    rounded: { true: {}, false: {} },
    theme: { ios: {}, material: { base: 'tracking-[0.01em]' } },
  },
  defaultVariants: { variant: 'solid', size: 'md', rounded: true },
})

type Slot = 'base' | 'color'
type Variants = {
  variant?: 'solid' | 'soft' | 'outline' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  rounded?: boolean
}

/** Global options of this component in ui.config.ts (`components.button`). */
export type ButtonConfig = ComponentConfig<Slot, Variants>

// Konsta's color keys per variant, for both themes
const colorKeys = {
  solid: ['fillBgIos', 'fillBgMaterial', 'fillTextIos', 'fillTextMaterial'],
  soft: ['tonalBgIos', 'tonalBgMaterial', 'tonalTextIos', 'tonalTextMaterial'],
  outline: ['outlineBgIos', 'outlineBgMaterial', 'textIos', 'textMaterial'],
  ghost: ['clearBgIos', 'clearBgMaterial', 'textIos', 'textMaterial'],
} as const

type Props = Variants & { ui?: Partial<Record<Slot, string>> } & Omit<
    ComponentProps<typeof KonstaButton>,
    'colors' | 'clear' | 'outline' | 'tonal' | 'small' | 'large' | 'rounded'
  >

export function Button({ variant, size, rounded, ui, className, ...rest }: Props) {
  const { cls, variants } = useSlots('button', theme, { variant, size, rounded }, ui)
  const v = variants.variant ?? 'solid'
  const color = cls('color')
  return (
    <KonstaButton
      {...rest}
      className={cls('base', className)}
      clear={v === 'ghost'}
      outline={v === 'outline'}
      tonal={v === 'soft'}
      small={variants.size === 'sm'}
      large={variants.size === 'lg'}
      rounded={variants.rounded ?? true}
      colors={color ? Object.fromEntries(colorKeys[v].map((k) => [k, color])) : undefined}
    />
  )
}
