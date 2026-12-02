import { ListItem, Toggle as KonstaToggle } from 'konsta/react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/** On/off switch as a list row with a label and an optional hint below. The whole row toggles. Put it inside a `List`. */
const theme = tv({
  slots: { base: '', label: '', hint: 'leading-snug whitespace-normal' },
  variants: { theme: { ios: {}, material: {} } },
})

type Slot = 'base' | 'label' | 'hint'

/** Global options of this component in ui.config.ts (`components.toggle`). */
export type ToggleConfig = ComponentConfig<Slot, Record<string, never>>

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  hint?: string
  ui?: Partial<Record<Slot, string>>
}

export function Toggle({ checked, onChange, label, hint, ui }: Props) {
  const { cls } = useSlots('toggle', theme, {}, ui)
  return (
    <ListItem
      label
      className={cls('base')}
      title={<span className={cls('label')}>{label}</span>}
      footer={hint && <span className={cls('hint')}>{hint}</span>}
      after={<KonstaToggle component="div" checked={checked} onChange={() => onChange(!checked)} />}
    />
  )
}
