import type { Mode } from './timeline.ts'

type LaunchEnv = {
  /** `?ident` in the URL: play even under test automation (the ident's own e2e tests) */
  forced: boolean
  /** `?noident` */
  disabled: boolean
  /** navigator.webdriver: Playwright and other automation */
  automated: boolean
  /** the page was reloaded (WebView reload, live update reload) */
  reload: boolean
  /** sessionStorage says this WebView showed the ident already (recreated or re-navigated page) */
  seen: boolean
}

/** Whether this page load is a cold start that gets the ident. */
export function shouldPlay(env: LaunchEnv) {
  if (env.disabled) return false
  if (env.forced) return true
  return !env.automated && !env.reload && !env.seen
}

/** Which version plays. */
export const chooseMode = (env: { reducedMotion: boolean; launchedFromLink: boolean }): Mode =>
  env.reducedMotion || env.launchedFromLink ? 'still' : 'full'
