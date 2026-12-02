import { ListInput } from 'konsta/react'
import { useState, type ComponentProps } from 'react'
import { tv } from 'tailwind-variants'
import { useSlots, useUiTheme, type ComponentConfig } from './config.tsx'

const prevent = (e: { preventDefault: () => void }) => e.preventDefault()

/**
 * Props for a control next to a focused input (a suggestion row, a reveal button): a tap on it keeps the focus, so
 * the input's blur does not take the control away before its click. iOS WebKit blurs on the compat mousedown, which
 * a prevented pointerdown does not stop, so both are prevented.
 */
export const keepFocus = { onPointerDown: prevent, onMouseDown: prevent }

/**
 * Text input as a list row (Konsta ListInput): label, value, error. Put it inside a `List`.
 * iOS: label above the value in a plain row. Material: outlined field with floating label (Material 3).
 * Password fields get a show/hide button (`reveal` labels). Corner radius: --ui-input-radius (ui/theme.css).
 * Slots: `input`, `error` (text and border color), `reveal` (the button).
 */
const theme = tv({
  slots: {
    input: '',
    // readable on light and dark (WCAG AA), unlike Konsta's red-500
    error: 'text-red-700 border-red-700 dark:text-red-300 dark:border-red-300',
    reveal:
      'absolute right-6 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full opacity-60 active:opacity-100',
  },
  variants: {
    // vertical middle of the input box (Konsta's layouts differ per platform)
    theme: { ios: { reveal: 'top-[42px]' }, material: { reveal: 'top-[36px]' } },
  },
})

type Slot = 'input' | 'error' | 'reveal'

/** Global options of this component in ui.config.ts (`components.input`). */
export type InputConfig = ComponentConfig<Slot, Record<string, never>>

type Props = {
  ui?: Partial<Record<Slot, string>>
  /** Password fields: labels of the show/hide button (screen readers). */
  reveal?: { show: string; hide: string }
  onRevealChange?: (shown: boolean) => void
} & ComponentProps<typeof ListInput>

export function Input({ ui, inputClassName, reveal, onRevealChange, type, ...rest }: Props) {
  const { cls } = useSlots('input', theme, {}, ui)
  const material = useUiTheme() === 'material'
  const [shown, setShown] = useState(false)
  const error = cls('error')
  const toggle = () => {
    setShown(!shown)
    onRevealChange?.(!shown)
  }
  return (
    <ListInput
      outline={material}
      floatingLabel={material}
      colors={{ errorText: error, errorBorder: error }}
      {...rest}
      type={reveal && shown ? 'text' : type}
      inputClassName={cls('input', reveal ? `pr-12 ${inputClassName ?? ''}` : inputClassName)}
    >
      {reveal && (
        <button
          type="button"
          className={cls('reveal')}
          aria-label={shown ? reveal.hide : reveal.show}
          aria-pressed={shown}
          // keep the focus in the input while toggling
          {...keepFocus}
          onClick={toggle}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M3 3l18 18" strokeLinecap="round" />}
          </svg>
        </button>
      )}
    </ListInput>
  )
}
