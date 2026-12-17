import { ListItem } from 'konsta/react'
import { SwitchControl } from './switch-control.tsx'
import { useId } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/** On/off switch as a list row with a label and an optional hint below. The whole row toggles. Put it inside a `List`. */
const theme = tv({
  slots: {
    base: '',
    label: 'whitespace-normal wrap-anywhere',
    hint: 'leading-snug whitespace-normal',
  },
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
  disabled?: boolean
  ui?: Partial<Record<Slot, string>>
}

export function Toggle({ checked, onChange, label, hint, disabled, ui }: Props) {
  const { cls } = useSlots('toggle', theme, {}, ui)
  const id = useId()
  return (
    <ListItem
      label
      className={cls('base', disabled ? 'opacity-50' : undefined)}
      titleWrapClassName="w-full! min-w-0 justify-between! [&>div:first-child]:whitespace-normal!"
      title={
        <span id={id} className={cls('label')}>
          {label}
        </span>
      }
      footer={
        hint && (
          <span id={id + '-hint'} className={cls('hint')}>
            {hint}
          </span>
        )
      }
      after={
        <SwitchControl
          checked={checked}
          disabled={disabled}
          labelId={id}
          hintId={hint ? id + '-hint' : undefined}
          onChange={onChange}
        />
      }
    />
  )
}
