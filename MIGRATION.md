# Migration

Breaking changes per package and release, newest first, with the steps to update an app. Written for people and for
coding agents.

## 0.2.0 (ident)

1. `vite.config.ts`: `taulitIdent()` becomes `taulitIdent({ gesture: 'stone' })` with the app's own gesture.
2. `package.json`: `ident:native` becomes `taulit-ident-native stone`. Run it and commit the files it writes, also the
   new `values-night/taulit_ident.xml` and `TaulitIdentGround.colorset`.
3. The ground follows the phone's appearance. Remove the old `#121417` from `capacitor.config.ts` (`backgroundColor`)
   and the scene delegates, and give window and web view the ground instead (Stone shows how).
4. Tests: `TIMELINES` is gone, `LENGTH[gesture]` says how long a gesture takes. The modes are `ti-full` and `ti-still`.

## 0.2.0 (native, navigation and UI)

1. Update all three packages together. UI now has a peer dependency on `@taulit/capacitor-native`.
   Apps that supply their own UI and navigation can install just the native package and use its `/controls` entry.
2. Run `pnpm exec cap sync` and rebuild the iOS (SwiftPM) and Android shells. Keep the existing photo picker and back
   plugins registered. The new TaulitControls plugin registers separately.
3. Keep the UI theme import and Tailwind source directives. Konsta handles switches on both platforms. Test large
   text, dark mode and swipe cancellation over a modal.

## 0.1.0 (all packages): moving an app from the template's local folders

The packages replace these folders of apps made from the taulit boilerplate:

| App folder                               | Package                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/ui/`                                | `@taulit/capacitor-ui` (`theme.css`: `@taulit/capacitor-ui/theme.css`, `PhotoViewer`: `@taulit/capacitor-ui/photo-viewer`) |
| `src/navigation/stack.tsx`, `preload.ts` | `@taulit/capacitor-navigation`                                                                                             |
| `src/native/`                            | `@taulit/capacitor-native`                                                                                                 |
| `src/taulit-ident/`                      | `@taulit/capacitor-ident` (Vite plugin: `@taulit/capacitor-ident/vite`)                                                    |

1. Add the packages and switch the imports (`../ui/button.tsx` → `@taulit/capacitor-ui`, and so on).
2. `src/index.css`: replace `@import './ui/theme.css'` with `@import '@taulit/capacitor-ui/theme.css'` and add
   `@source '../node_modules/@taulit/capacitor-ui/dist'` and `@source '../node_modules/@taulit/capacitor-navigation/dist'`.
3. `package.json`: `ident:native` becomes `taulit-ident-native`.
4. Delete the old folders. App specific files stay (e.g. `navigation/tabs.ts`).
5. Component option types: `declare module './config.tsx'` augmentations become
   `declare module '@taulit/capacitor-ui'`.
