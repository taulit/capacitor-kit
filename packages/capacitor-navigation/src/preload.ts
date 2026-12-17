import type { AnyRouter } from '@tanstack/react-router'

/** Warm selected destinations after first paint. Omitting ids loads all routes for fixtures. */
export function preloadRoutes(router: AnyRouter, ids?: readonly string[]) {
  return Promise.all(
    Object.values(router.routesById)
      .filter((route) => !ids || ids.includes(route.id))
      .map(async (route) => {
        try {
          await router.loadRouteChunk(route)
        } catch (error) {
          console.warn('Route chunk failed', error)
        }
      }),
  )
}
