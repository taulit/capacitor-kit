# @taulit/capacitor-navigation

Native feeling page stack on top of TanStack Router for Capacitor apps: pages slide in, the iOS edge swipe and
Android predictive back drag the page along, covered pages stay mounted (state, scroll) and keep showing their own
params. Input is never blocked during transitions: tapping fast must stay instant.

## Setup

```tsx
// routes/__root.tsx
import { Stack } from '@taulit/capacitor-navigation'

export const Route = createRootRoute({ component: () => <Stack rootBack={tabRootBack} /> })
```

- `rootBack(pathname)`: where Android back goes on a root page (e.g. the first tab), `undefined` leaves the app.
- `useStackBack()`: back with the stack's animation; `usePopToRoot()(to)`: back to the root entry from any depth,
  then show the root page `to`; `useIsRootEntry()`; `useCloseOnBack(open, close)`: system back closes an overlay
  first.
- `preloadRoutes(router, ids)` warms selected route IDs after the first screen. Omitting IDs warms every route.

Needs the app's Android plugin `TaulitNative` (see `@taulit/capacitor-native`) for predictive back, and the Tailwind
`@source` for this package (see `@taulit/capacitor-ui`).

**Pinned router:** the stack reads TanStack Router internals (`router.stores`), so this package asks for one exact
`@tanstack/react-router` version. A new router version comes with a new release of this package, tested against it.
