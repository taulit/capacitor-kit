import type { AnyRouter } from '@tanstack/react-router'

/**
 * Loads every lazy route's chunk (vite.config.ts splits route components off the entry), so no page waits for its
 * code when it opens. main.tsx calls it right after the first screen; the e2e fixture before its first render.
 */
export function preloadRoutes(router: AnyRouter) {
  return Promise.all(
    Object.values(router.routesById).map((route) =>
      Promise.resolve(router.loadRouteChunk(route)).catch((e: unknown) =>
        console.warn('Route chunk failed', e),
      ),
    ),
  )
}
