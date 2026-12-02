import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export const platform = Capacitor.getPlatform()

type BackEvent = { progress: number; edge: 'left' | 'right' }

/**
 * The app's Android plugin `TaulitNative` (the template ships it: android/.../TaulitNativePlugin.java). Its ident methods
 * (identHandoff, identLaunch) are called by the ident's boot script through the bridge (@taulit/capacitor-ident).
 */
interface TaulitNativePlugin {
  /** Intercept system back (predictive back) only while the stack can pop. */
  setBackEnabled(options: { enabled: boolean }): Promise<void>
  /** Whether the build has Firebase (google-services.json); only with push notifications. */
  pushConfigured(): Promise<{ configured: boolean }>
  addListener(
    event: 'backStarted' | 'backProgress',
    cb: (e: BackEvent) => void,
  ): Promise<PluginListenerHandle>
  addListener(event: 'backCancelled' | 'backInvoked', cb: () => void): Promise<PluginListenerHandle>
}

export const TaulitNative = registerPlugin<TaulitNativePlugin>('TaulitNative')
