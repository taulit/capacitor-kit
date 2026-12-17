import { Capacitor, registerPlugin } from '@capacitor/core'

type Feedback = 'selection' | 'hold' | 'confirm' | 'error'
interface Controls {
  feedback(options: { kind: Feedback }): Promise<void>
  choose(options: { items: string[]; cancel: string }): Promise<{ index: number }>
  preview(options: { path: string; side: number }): Promise<{ path: string }>
  release(options: { path: string }): Promise<void>
}
const controls = registerPlugin<Controls>('TaulitControls')
const available = () =>
  Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('TaulitControls')

/** Best effort. An older shell must never delay or interrupt the action. */
export function feedback(kind: Feedback = 'selection') {
  if (available()) void controls.feedback({ kind }).catch(() => {})
  else if (kind === 'hold' && typeof navigator !== 'undefined') navigator.vibrate?.(8)
}

/** -1 is cancellation. Only an unavailable presentation should open the web fallback. */
export async function chooseAction(items: string[], cancel: string) {
  if (!available()) return undefined
  try {
    return (await controls.choose({ items, cancel })).index
  } catch {
    return undefined
  }
}

/** Only accepts a picker cache path. Keep the original in place for editing, sharing and Live Photos. */
export async function photoPreview(path: string, side: number): Promise<Blob | undefined> {
  if (!available()) return undefined
  try {
    const preview = await controls.preview({ path, side })
    try {
      const response = await fetch(Capacitor.convertFileSrc(preview.path))
      if (response.ok && response.headers.get('content-type')?.startsWith('image/jpeg'))
        return await response.blob()
    } finally {
      await controls.release(preview).catch(() => {})
    }
  } catch {
    /* Older shells, unsupported formats and shared files use the web decoder. */
  }
  return undefined
}
