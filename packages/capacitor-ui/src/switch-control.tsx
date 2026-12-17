import { feedback } from '@taulit/capacitor-native'
import { Toggle as KonstaToggle } from 'konsta/react'

type Props = {
  checked: boolean
  disabled?: boolean
  labelId: string
  hintId?: string
  onChange: (value: boolean) => void
}

export function SwitchControl({ checked, disabled, labelId, hintId, onChange }: Props) {
  return (
    <KonstaToggle
      component="div"
      className="taulit-toggle"
      colors={{
        bgMaterial: 'bg-transparent',
        borderMaterial: 'border-current',
        thumbBgMaterial: 'bg-current',
      }}
      ref={(node: HTMLElement | null) => {
        // Konsta forwards ARIA props to its wrapper. Label the actual input.
        const input = node?.querySelector('input')
        if (!input) return
        input.setAttribute('aria-labelledby', labelId)
        if (hintId) input.setAttribute('aria-describedby', hintId)
        else input.removeAttribute('aria-describedby')
      }}
      checked={checked}
      disabled={disabled}
      onChange={() => {
        feedback()
        onChange(!checked)
      }}
    />
  )
}
