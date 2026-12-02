# Migration

Breaking changes per package and release, newest first, with the steps to update an app. Written for people and for
coding agents.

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
