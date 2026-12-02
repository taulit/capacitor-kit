import { Searchbar as KonstaSearchbar } from 'konsta/react'
import { tv } from 'tailwind-variants'
import { useSlots, useUiTheme, type ComponentConfig } from './config.tsx'

/**
 * Search field with clear button (Konsta Searchbar) on the page's 16 px gutters. Controlled: `value` + `onChange`
 * with the text.
 */
const theme = tv({
  slots: { base: 'px-4' },
  variants: { theme: { ios: {}, material: {} } },
})

/** Global options of this component in ui.config.ts (`components.searchbar`). */
export type SearchbarConfig = ComponentConfig<'base', Record<string, never>>

type Props = {
  value: string
  onChange: (value: string) => void
  placeholder: string
  onFocus?: () => void
  ui?: { base?: string }
}

export function Searchbar({ value, onChange, placeholder, onFocus, ui }: Props) {
  const { cls } = useSlots('searchbar', theme, {}, ui)
  // Material's searchbar reaches past its parent (made for a navbar); here it sits in the gutter like on iOS.
  // Konsta's Searchbar ignores className, so the wrapper reaches its root.
  const material = useUiTheme() === 'material'
  return (
    <div className={cls('base', material ? '[&>.k-searchbar]:mx-0! [&>.k-searchbar]:w-full!' : '')}>
      <KonstaSearchbar
        // neutral like the iOS field, not Konsta's tint of the primary (the copper would turn it peach)
        colors={{
          inputBgMaterial: 'bg-md-light-surface-3 dark:bg-md-dark-surface-3',
        }}
        value={value}
        placeholder={placeholder}
        onInput={(e: { target: HTMLInputElement }) => onChange(e.target.value)}
        onClear={() => onChange('')}
        onFocus={onFocus}
      />
    </div>
  )
}
