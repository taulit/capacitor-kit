import { feedback } from '@taulit/capacitor-native'
import { Segmented as KonstaSegmented, SegmentedButton } from 'konsta/react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/** Switch between a few options (tabs inside a page). */
const theme = tv({
  slots: { base: '', button: '' },
  variants: { theme: { ios: {}, material: {} } },
})

type Slot = 'base' | 'button'

/** Global options of this component in ui.config.ts (`components.segmented`). */
export type SegmentedConfig = ComponentConfig<Slot, Record<string, never>>

type Props<T extends string> = {
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
  ui?: Partial<Record<Slot, string>>
}

export function Segmented<T extends string>({ options, value, onChange, ui }: Props<T>) {
  const { cls } = useSlots('segmented', theme, {}, ui)
  return (
    <KonstaSegmented strong rounded className={cls('base')}>
      {options.map(([option, label]) => (
        <SegmentedButton
          key={option}
          className={cls('button')}
          active={value === option}
          aria-pressed={value === option}
          onClick={() => {
            if (value !== option) feedback()
            onChange(option)
          }}
        >
          {label}
        </SegmentedButton>
      ))}
    </KonstaSegmented>
  )
}
