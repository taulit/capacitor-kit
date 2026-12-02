# taulit/capacitor-kit

Shared packages for taulit Capacitor apps (React, TanStack Router, Konsta, Tailwind):

| Package                                                         | What                                                                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`@taulit/capacitor-ui`](packages/capacitor-ui)                 | components in the style of Nuxt UI (`tailwind-variants`, `defineUiConfig`, `ui` prop) on top of Konsta |
| [`@taulit/capacitor-navigation`](packages/capacitor-navigation) | page stack with iOS edge swipe and Android predictive back                                             |
| [`@taulit/capacitor-native`](packages/capacitor-native)         | native helpers (predictive back, system photo picker)                                                  |
| [`@taulit/capacitor-ident`](packages/capacitor-ident)           | the taulit studio intro on every cold start                                                            |

Planned: `@taulit/capacitor-ios-shell` (SwiftPM iOS shell for xtool on Linux) and the native code of
`@taulit/capacitor-native` as a real Capacitor plugin.

## Development

```sh
pnpm install
pnpm check      # format, build, lint, typecheck, tests
```

Try a change in an app before releasing it: `pnpm build` here, then in the app
`pnpm link ../capacitor-kit/packages/capacitor-ui` (and back with `pnpm install`).

## Releases

Changesets: every change gets one (`pnpm changeset`). `pnpm version` applies them; once that commit is on `main`,
the release workflow publishes the new versions to npm (with provenance). Apps get them as Renovate PRs. Breaking
changes are described in [`MIGRATION.md`](MIGRATION.md) so an agent can update an app.

MIT licensed.
