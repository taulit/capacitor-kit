import { useState } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, type ComponentConfig } from './config.tsx'

/**
 * One-time code in separate boxes (default: 3 + 3). A real input lies on top (transparent), so typing, pasting,
 * deleting and the keyboard's code autofill work like in any input.
 */
const theme = tv({
  slots: {
    base: 'relative mx-4 my-6',
    groups: 'flex justify-center gap-4',
    group: 'flex gap-2',
    box: 'flex h-14 w-11 items-center justify-center rounded-xl border-2 text-2xl font-semibold tabular-nums transition-colors duration-150 border-black/15 bg-white dark:border-white/20 dark:bg-white/5',
    active: 'border-primary',
    input: 'absolute inset-0 h-full w-full cursor-text opacity-0',
    error: 'mt-3 text-center text-xs text-red-700 dark:text-red-300',
  },
  variants: { theme: { ios: {}, material: {} } },
})

type Slot = 'base' | 'groups' | 'group' | 'box' | 'active' | 'input' | 'error'

/** Global options of this component in ui.config.ts (`components.codeInput`). */
export type CodeInputConfig = ComponentConfig<Slot, Record<string, never>>

type Props = {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  groups?: number[]
  label: string
  error?: string
  ui?: Partial<Record<Slot, string>>
}

export function CodeInput({ value, onChange, onBlur, groups = [3, 3], label, error, ui }: Props) {
  const { cls } = useSlots('codeInput', theme, {}, ui)
  const [focused, setFocused] = useState(false)
  const length = groups.reduce((a, b) => a + b, 0)
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((a, b) => a + b, 0))
  return (
    <div className={cls('base')}>
      <div className={cls('groups')} aria-hidden>
        {groups.map((size, g) => (
          <div key={g} className={cls('group')}>
            {Array.from({ length: size }, (_, i) => {
              const index = starts[g]! + i
              const active = focused && index === Math.min(value.length, length - 1)
              return (
                <div key={index} className={cls('box', active ? cls('active') : undefined)}>
                  {value[index] ?? ''}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <input
        aria-label={label}
        className={cls('input')}
        value={value}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={length}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          onBlur?.()
        }}
      />
      {error && (
        <p role="alert" className={cls('error')}>
          {error}
        </p>
      )}
    </div>
  )
}
