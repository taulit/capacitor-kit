# @taulit/capacitor-ident

The taulit sign on every cold start of an app. It stands at once, in the app's colors, while the app loads. Once the
app's first screen is there, it makes one gesture that belongs to this app only and opens onto it.

| Gesture | What happens                                                                                                                                   | Length |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `stone` | the sign drops, the ground cracks and breaks open like a geode, the app lies inside; with sound                                                | 1.4 s  |
| `radau` | the sign ducks, jumps, nearly falls apart in the air and crashes down so hard that the whole wall comes off: it swings from a corner and drops | 1.76 s |

The native apps (Helix, Breathspiral) draw their gestures themselves.

## Setup

```ts
// vite.config.ts
import { taulitIdent } from '@taulit/capacitor-ident/vite'
export default defineConfig({ plugins: [taulitIdent({ gesture: 'stone' }), react()] })

// main.tsx, once the first screen is committed
import { identAppReady } from '@taulit/capacitor-ident'
identAppReady()
```

The native side (splash hand-off, launch info, audio session) lives in the app, see "Native pieces" below. In a new
app or after a change of the sign or its colors run `pnpm exec taulit-ident-native <gesture>` in the app folder (the
one with `android/` and `ios/`).

## How it works

- **First paint.** The Vite plugin inlines the overlay (`markup.ts`), its stylesheet and the boot script (`boot.ts`,
  bundled to a classic IIFE for Chrome 60 / Safari 15) into the app's `index.html`. The script runs before the first
  paint and draws the sign as on the native splash: 140 dp/pt wide, centred on the app's ground.
- **It waits, then plays.** The sign stands until the splash has gone and the app has rendered (`identAppReady()`,
  `READY_WAIT` at most). Then the app gets its first raster below the standing sign (`settle`), so nothing competes
  with the gesture for frames.
- **The gesture** is a function of the time that draws flat shapes onto one canvas (`gestures/`). What it leaves
  transparent shows the app. A late frame moves the time on by `LONGEST_FRAME` at most, so no part is skipped.
- **Colors** (`looks.ts`) follow the phone's light or dark appearance, because the native splash knows only that.
- **No gesture** (`still`: the sign stands, then a short fade) with `prefers-reduced-motion` and when a deep link
  (`App.getLaunchUrl()`) or a notification (Android: launch intent; iOS: `shortenIdent()` from push.ts) started the
  app. A tap fades it out at any time and does not reach the app.
- **Skipped** on reloads, when this WebView showed it already (sessionStorage, e.g. after a live update reload),
  under automation (`navigator.webdriver`) and with `?noident`. `?ident` forces it (e2e tests).
- **Sound** (`sound.ts`): Web Audio only, no files. It never interrupts other audio (iOS: `.ambient`, see below) and
  is silent where the platform expects quiet: the silent switch on iOS; on Android the ringer on silent, Do Not
  Disturb or the media volume at 0 (`TaulitNativePlugin.identSound()`). Nothing ever waits for audio.
- **Failsafes.** Should the boot script fail to run or throw, the overlay never stays: the stylesheet hides it and
  lets taps through (`FAILSAFE`, `FAILSAFE_RUNNING`), `identAppReady()` removes it when `window.taulitIdent` is
  missing, and `run()` cleans up in `finally`. The overlay is `aria-hidden`, the app below is `inert` meanwhile.

### Hand-off from the Android splash

While Android keeps its splash the activity draws nothing, and timers in the WebView run on. So the boot script calls
`TaulitNativePlugin.identHandoff()` at once. The native side posts a
[visual state callback](<https://developer.android.com/reference/android/webkit/WebView#postVisualStateCallback(long,%20android.webkit.WebView.VisualStateCallback)>),
which fires when the next draw would show the current DOM, releases the splash without an exit animation and resolves
the call once the system has removed it. The splash goes 2.5 s after `onCreate` regardless. An app without this plugin
still works, but may show its background for a moment between splash and sign. iOS needs no hand-off: its launch
screen stays until the app draws.

## iOS audio session: an app-wide default

For an ident with sound the app delegates set `AVAudioSession` to `.ambient` at launch, so it never stops the user's
music. That category holds for the **whole app**: any sound the app plays later also mixes with other audio and is
muted by the silent switch. An app that plays real media must switch to `.playback` when it starts that media, and
back to `.ambient` when it stops. In the WebView, `navigator.audioSession.type = 'playback'` asks WebKit for the same.

## API (`@taulit/capacitor-ident`)

| Function           | Use                                                       |
| ------------------ | --------------------------------------------------------- |
| `identAppReady()`  | the app's first screen is committed (main.tsx)            |
| `useIdentActive()` | whether the ident covers the app (status bar style waits) |
| `shortenIdent()`   | launched from a notification after all (push.ts)          |
| `replayIdent()`    | plays it again (dev tools, kitchensink), `slow` for 1/8   |

## A gesture for another app

Add its name and colors to `looks.ts`, its length to `timeline.ts` and a function to `gestures/`. It must start with
the sign as it stands and leave the canvas empty at the end; `gestures.test.ts` checks both.

## Native pieces in the app

- Android: `MainActivity.java` (keeps the splash until the WebView can draw), `TaulitNativePlugin.java`
  (`identHandoff`, `identLaunch`), `styles.xml` (`AppTheme.NoActionBarLaunch`)
- iOS: `Info.plist` `UILaunchScreen` + `xtool.yml` resources for xtool, `LaunchScreen.storyboard` for Xcode; the
  window and the web view get the ground as background
