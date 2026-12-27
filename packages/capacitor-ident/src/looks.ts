/** The apps whose gesture this package draws. Native apps (Helix, Breathspiral) draw their own. */
export type GestureName = 'stone' | 'radau'

export type Look = {
  /** the ground of splash and ident */
  ground: string
  /** the sign */
  ink: string
  /** SystemBars style: LIGHT has dark icons for a light ground */
  bars: 'LIGHT' | 'DARK'
}

/** Colors by the phone's appearance, as the native splash knows only that one. */
export const LOOKS: Record<GestureName, { light: Look; dark: Look }> = {
  stone: {
    light: { ground: '#F5F5F4', ink: '#1C1917', bars: 'LIGHT' },
    dark: { ground: '#1C1917', ink: '#F5F5F4', bars: 'DARK' },
  },
  // light icons as in the rest of the app, which may never set a style of its own
  radau: {
    light: { ground: '#FF4599', ink: '#28021B', bars: 'DARK' },
    dark: { ground: '#FF4599', ink: '#28021B', bars: 'DARK' },
  },
}
