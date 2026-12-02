import { List as KonstaList, ListItem as KonstaListItem } from 'konsta/react'
import type { ComponentProps } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, useUiTheme, type ComponentConfig } from './config.tsx'

const listTheme = tv({
  slots: { base: '' },
  variants: {
    // card: rows on a rounded surface; form: input fields (Material: outlined fields without a card around them)
    variant: { card: {}, form: {} },
    inset: { true: {}, false: {} },
    strong: { true: {}, false: {} },
    theme: { ios: {}, material: {} },
  },
  defaultVariants: { variant: 'card', inset: true, strong: true },
})
const itemTheme = tv({
  slots: { base: '', title: '' },
  variants: { theme: { ios: {}, material: {} } },
})

type ListVariants = { variant?: 'card' | 'form'; inset?: boolean; strong?: boolean }

/** Global options of this component in ui.config.ts (`components.list`). */
export type ListConfig = ComponentConfig<'base', ListVariants>
/** Global options of this component in ui.config.ts (`components.listItem`). */
export type ListItemConfig = ComponentConfig<'base' | 'title', Record<string, never>>

type ListProps = ListVariants & { ui?: { base?: string } } & Omit<
    ComponentProps<typeof KonstaList>,
    'inset' | 'strong'
  >

export function List({ variant, inset, strong, ui, className, ...rest }: ListProps) {
  const { cls, variants } = useSlots('list', listTheme, { variant, inset, strong }, ui)
  const theme = useUiTheme()
  const bare = variants.variant === 'form' && theme === 'material'
  return (
    <KonstaList
      {...rest}
      className={cls('base', className)}
      inset={bare ? false : variants.inset}
      strong={bare ? false : variants.strong}
    />
  )
}

type ListItemProps = { ui?: { base?: string; title?: string } } & ComponentProps<
  typeof KonstaListItem
>

export function ListItem({ ui, className, titleWrapClassName, ...rest }: ListItemProps) {
  const { cls } = useSlots('listItem', itemTheme, {}, ui)
  return (
    <KonstaListItem
      {...rest}
      className={cls('base', className)}
      titleWrapClassName={cls('title', titleWrapClassName)}
    />
  )
}
