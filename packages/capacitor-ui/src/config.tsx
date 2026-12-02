// UI core, the future @taulit/capacitor-ui (phase 5). Nuxt UI style: every component has a theme
// (tailwind-variants with slots and variants), the app overrides it globally in ui.config.ts and per instance
// with the `ui` prop. Konsta renders underneath: iOS theme on iOS, Material on Android.
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
// type only: the components import useSlots from here, this file only names their option types
import type { ButtonConfig } from './button.tsx'
import type { CodeInputConfig } from './code-input.tsx'
import type { InputConfig } from './input.tsx'
import type { ListConfig, ListItemConfig } from './list.tsx'
import type { NoticeConfig } from './notice.tsx'
import type { ScreenConfig } from './screen.tsx'
import type { SearchbarConfig } from './searchbar.tsx'
import type { SegmentedConfig } from './segmented.tsx'
import type { ToggleConfig } from './toggle.tsx'

/** Global override for one component: extra classes per slot (they win over the defaults) and other default variants. */
export type ComponentConfig<Slot extends string, Variants> = {
  slots?: Partial<Record<Slot, string>>
  defaultVariants?: Partial<Variants>
}

/**
 * Every component with global options. An interface, so an app can add its own components that use useSlots():
 * `declare module '@taulit/capacitor-ui' { interface UiComponents { myCard: ComponentConfig<...> } }`.
 */
export interface UiComponents {
  button: ButtonConfig
  codeInput: CodeInputConfig
  input: InputConfig
  list: ListConfig
  listItem: ListItemConfig
  notice: NoticeConfig
  screen: ScreenConfig
  searchbar: SearchbarConfig
  segmented: SegmentedConfig
  toggle: ToggleConfig
}

export type UiConfig = {
  /**
   * Dark mode rule: follow the system, force light or dark, or `toggle`: the user picks system/light/dark in the
   * settings (stored as the `theme` setting).
   */
  darkMode: 'system' | 'light' | 'dark' | 'toggle'
  components: { [K in keyof UiComponents]?: UiComponents[K] }
}

export const defineUiConfig = (config: UiConfig) => config

/** Platform look: Konsta's iOS theme on iOS, Material 3 on Android. Every component theme gets it as variant `theme`. */
export type UiTheme = 'ios' | 'material'

const UiContext = createContext<{ config: UiConfig; theme: UiTheme }>({
  config: { darkMode: 'system', components: {} },
  theme: 'ios',
})

export function UiProvider({
  config,
  theme,
  children,
}: {
  config: UiConfig
  theme: UiTheme
  children: ReactNode
}) {
  return <UiContext.Provider value={{ config, theme }}>{children}</UiContext.Provider>
}

export const useUiConfig = () => useContext(UiContext).config
export const useUiTheme = () => useContext(UiContext).theme

type Theme<Slot extends string, Variants> = ((
  variants: Variants & { theme: UiTheme },
) => Record<Slot, (opts?: { class?: string }) => string>) & { defaultVariants?: Partial<Variants> }

/**
 * Resolves a component's classes and variants. Variants: the theme's defaults, then ui.config.ts, then the props;
 * the platform comes in as variant `theme`. Classes: theme, then ui.config.ts, then the `ui` prop and `className`
 * (later classes win, tailwind-merge).
 */
export function useSlots<Slot extends string, Variants extends Record<string, unknown>>(
  name: keyof UiComponents,
  theme: Theme<Slot, Variants>,
  variants: Variants,
  ui?: Partial<Record<Slot, string>>,
) {
  const { config: uiConfig, theme: platform } = useContext(UiContext)
  const config = uiConfig.components[name] as ComponentConfig<Slot, Variants> | undefined
  const defined = Object.fromEntries(Object.entries(variants).filter(([, v]) => v !== undefined))
  const resolved = { ...theme.defaultVariants, ...config?.defaultVariants, ...defined } as Variants
  const slots = theme({ ...resolved, theme: platform })
  const cls = (slot: Slot, className?: string) =>
    twMerge(slots[slot](), config?.slots?.[slot], ui?.[slot], className)
  return { cls, variants: resolved }
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')

/** Whether the UI is dark, from the config's rule and (for `toggle`) the user's choice. */
export function useDark(choice: 'system' | 'light' | 'dark') {
  const { darkMode } = useUiConfig()
  const systemDark = useSyncExternalStore(
    (l) => {
      darkQuery.addEventListener('change', l)
      return () => darkQuery.removeEventListener('change', l)
    },
    () => darkQuery.matches,
  )
  const rule = darkMode === 'toggle' ? choice : darkMode
  return rule === 'system' ? systemDark : rule === 'dark'
}
