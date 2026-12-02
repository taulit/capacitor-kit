# @taulit/capacitor-ui

UI components for taulit Capacitor apps, in the style of Nuxt UI: every component has a theme (tailwind-variants with
slots and variants), the app overrides it globally in `ui.config.ts` and per instance with the `ui` prop. Konsta
renders underneath: its iOS theme on iOS, Material 3 on Android. Dark mode is true black on both platforms.

Components: `Button`, `CodeInput`, `Input` (plus `keepFocus`), `List` / `ListItem`, `Notice`, `Screen`
(navbar, iOS large title, `barMaterial`), `Searchbar`, `Segmented`, `Toggle`. `PhotoViewer` (full screen, pinch zoom, swipe)
comes from `@taulit/capacitor-ui/photo-viewer`, so an app can load it lazily.

## Setup

```sh
pnpm add @taulit/capacitor-ui @taulit/capacitor-navigation @taulit/capacitor-native konsta tailwind-variants tailwind-merge
```

```css
/* src/index.css */
@import 'tailwindcss';
@import 'konsta/react/theme.css';
/* the components' classes, so Tailwind generates them */
@source '../node_modules/@taulit/capacitor-ui/dist';
@source '../node_modules/@taulit/capacitor-navigation/dist';
@import '@taulit/capacitor-ui/theme.css';
@import './theme.css'; /* the app's own overrides load after */
```

```tsx
// ui.config.ts
import { defineUiConfig } from '@taulit/capacitor-ui'

export const uiConfig = defineUiConfig({
  darkMode: 'toggle', // or 'system' | 'light' | 'dark'
  components: {
    screen: { slots: { title: 'font-display' } },
  },
})

// main.tsx: around the app
<UiProvider config={uiConfig} theme={platform === 'android' ? 'material' : 'ios'}>
  <App />
</UiProvider>
```

`useDark(choice)` tells whether the UI is dark (for KonstaApp's `dark` prop and the status bar), `useUiTheme()` gives
the platform look.

## Own components with global options

```ts
import { useSlots, type ComponentConfig } from '@taulit/capacitor-ui'

declare module '@taulit/capacitor-ui' {
  interface UiComponents {
    card: ComponentConfig<'base' | 'title', { tone: 'plain' | 'brand' }>
  }
}
// in the component: const { cls } = useSlots('card', theme, { tone }, ui)
```

Precedence: the theme's defaults, then `ui.config.ts`, then props; classes from the theme, then `ui.config.ts`, then
the `ui` prop and `className` (later wins, tailwind-merge).
