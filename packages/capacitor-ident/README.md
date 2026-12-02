# @taulit/capacitor-ident

The studio intro of every taulit app ("Meissel"): on each cold start the taulit mark is cut into stone, scored
hairlines, strokes chiselled in order, the stem driven down with a small impact and chips, then TAULIT letter by
letter, and the ident hands off into the app (~1.2 s). Synthesised sounds go with it. Part of every taulit app.

## Setup

```ts
// vite.config.ts
import { taulitIdent } from '@taulit/capacitor-ident/vite'
export default defineConfig({ plugins: [taulitIdent(), react()] })

// main.tsx, once the first screen is committed
import { identAppReady } from '@taulit/capacitor-ident'
identAppReady()
```

The native side (splash hand-off, launch info, audio session) lives in the app, see "Native pieces" below; the
taulit boilerplate ships all of it. After a logo change, or once in a new app, run `pnpm exec taulit-ident-native` in
the app folder (the one with `android/` and `ios/`).

## How it works

- **First paint.** The Vite plugin inlines the overlay (`markup.ts`), its stylesheet and the boot script (`boot.ts`,
  bundled with the package to a classic IIFE for Chrome 60 / Safari 15, ~3.8 kB gzip) into the app's `index.html`. The first frame equals the native splash: the
  dim mark, 160 × 160 dp/pt, centred on `#121417`.
- **One clock.** The CSS animations start with the first frame that gets their style done, on a slow device well
  after the mode class is set (a slow CI runner: 176 ms). So the controller and its timers (final frame, hand-off,
  sound) start from the animations' actual start (`ready`, their `currentTime`; `START_WAIT` at most, a tap ends the
  wait), and the hand-off never comes before the final frame. Slow motion stretches the CSS times by the same `--k`.
- **Hand-off from the splash.** The ident's clock starts only once its first frame is on screen, so nothing plays unseen; until then the overlay has no mode class
  and stands still. Android keeps its splash (`MainActivity`, `Theme.SplashScreen`, `setKeepOnScreenCondition`),
  and while it is kept the activity draws nothing, yet the WebView's animation timeline and timers would run on. So
  the boot script calls `TaulitNativePlugin.identHandoff()` at once; the native side posts a
  [visual state callback](<https://developer.android.com/reference/android/webkit/WebView#postVisualStateCallback(long,%20android.webkit.WebView.VisualStateCallback)>)
  (it fires when the next draw would show the current DOM, without drawing; ~20 to 40 ms on the emulator), releases
  the splash (no exit animation) and resolves the call once the system has removed it (exit listener, 500 ms
  fallback). iOS has no keep-on-screen: its launch screen goes when the app draws, and the boot script waits for
  two animation frames (WebKit runs them only while it renders, at most 120 ms). Safety nets: the splash goes 2.5 s
  after `onCreate` regardless; every wait (`pacing.ts`, limits in `timeline.ts`) also has a real timer, so missing
  frames (Home pressed during the launch, screen off) never hold the app; a tap ends any wait at once and fades the
  ident out (also before the start, during the warm-up and during the reveal). The handoff call is made even when
  a page lacks the overlay.
- **Android: one UI thread for everything.** An Android WebView draws through the app's UI thread, so any slow
  frame (raster on a slow GPU, the app's start, opening the audio output) freezes the ident's picture while its
  clock runs on, and the cuts were skipped. Measured on a software-rendered emulator: the app's first raster and
  the ident's own first animated frames each held the screen for 300 to 600 ms. Therefore, on Android only:
  - after the splash the start also waits for the app's first screen (`identAppReady()`), whose start would stall
    the cuts, for `APP_WAIT` (1 s) at most: a slow app cannot stretch the first frame, it is hidden below anyway;
  - the app below is `visibility: hidden` while the ident covers it, so it is not rastered under the cuts;
  - a warm-up runs the animations at 1/1000 speed behind the first frame (`ti-hold`, `--h`, then seeked) until
    frames come on time again (at most `WARM_WAIT`), then from the start: the layers are rastered before the clock
    runs;
  - the AudioContext opens while the first frame stands still, not at the start;
  - at the hand-off the app is revealed below the still final frame (the overlay at opacity .999, so the compositor
    rasters what it covers) and the fade starts once frames come on time (at most `REVEAL_WAIT`, never past the hard
    cap, which bounds the whole ident up to its fade); the hard cap and a tap fade at once.
- **Play.** The composition grows from the native size to its full size (mark ~58 % of the width, capped on tablets
  and in landscape) while the guide hairlines are scored, then the cuts run. Only `transform` and `opacity` on HTML
  boxes; a stroke is a clip box sliding in while its content slides back.
- **Out.** The app boots underneath. At the final frame the ident fades (220 ms) once the app has rendered
  (`identAppReady()` in main.tsx), holding the final frame for a slow app up to 3 s. A tap skips it (120 ms, does not
  reach the app). The app's status bar style waits for it (`useIdentActive()`).
- **Versions** (`timeline.ts`): `full`; `short` (~0.5 s) when launched from a deep link (`App.getLaunchUrl()`) or a
  notification (Android: launch intent; iOS: `shortenIdent()` from push.ts); `still` for `prefers-reduced-motion`
  (final frame, fade after 350 ms).
- **Skipped** on reloads, when this WebView showed it already (sessionStorage, e.g. after a live update reload),
  under automation (`navigator.webdriver`) and with `?noident`. `?ident` forces it (its own e2e tests).
- **Sound** (`sound.ts`): Web Audio only, no files. A soft scratch for the hairlines, a chisel tap plus scrape per
  stroke, a low stone impact with chip ticks when the stem lands and a short resonant tail, a tick per letter. The
  short version keeps one tap and the impact; a tap skip or a cut-short ident ramps it down. It never interrupts other
  audio (iOS: AVAudioSession `.ambient`, see below, and WebKit's `navigator.audioSession`, set to `ambient` only while
  the ident's AudioContext is open, then back to `auto`), and is silent where the platform expects quiet: on iOS the
  silent switch (`.ambient`), on Android the ringer on silent ("Mute"), Do Not Disturb or the media volume at 0
  (`TaulitNativePlugin.identSound()`; an answer after the start still starts it, from where the ident is). Vibrate
  does not silence it on Android: the WebView plays on the media stream, which vibrate leaves alone (an earlier rule
  "ringer on normal only" kept it silent on most phones, which sit on vibrate). Autoplay needs no gesture on either
  platform: Capacitor sets `mediaPlaybackRequiresUserGesture(false)` (Android) and
  `mediaTypesRequiringUserActionForPlayback = []` (iOS). It stays silent when the AudioContext cannot start. Nothing ever waits for audio; the context is closed after the ident.
- **Failsafes.** Should the boot script fail to run (a syntax error in an old WebView; it is built for Chrome 60 /
  Safari 15) or throw, the overlay never stays: the stylesheet hides it and lets taps through after 5 s (counted
  again once a mode class is set, so a long wait for the splash does not cut it; times in `timeline.ts`),
  `identAppReady()` removes it when `window.taulitIdent` is missing, and `run()` cleans up in `finally`. The overlay
  is decorative (`aria-hidden`), the app below is `inert` while it shows.

## iOS audio session: an app-wide default

Both app delegates set `AVAudioSession` to `.ambient` at launch, so the ident never stops the user's music. That
category holds for the **whole app**: any sound the app plays later also mixes with other audio and is muted by the
silent switch. Fine for UI sounds; an app that plays real media (a player, video with sound, voice) must switch to
`.playback` when it starts that media, e.g. in a small native plugin method called before playing:

```swift
try? AVAudioSession.sharedInstance().setCategory(.playback)
try? AVAudioSession.sharedInstance().setActive(true)
```

and back to `.ambient` when it stops. In the WebView, `navigator.audioSession.type = 'playback'` asks WebKit for the
same. Keep `.ambient` at launch either way: the ident plays before the app could decide anything.

## API (`@taulit/capacitor-ident`)

| Function           | Use                                                       |
| ------------------ | --------------------------------------------------------- |
| `identAppReady()`  | the app's first screen is committed (main.tsx)            |
| `useIdentActive()` | whether the ident covers the app (status bar style waits) |
| `shortenIdent()`   | launched from a notification after all (push.ts)          |
| `replayIdent()`    | plays it again (dev tools, kitchensink), `slow` for 1/8   |

## Changing the logo

Edit `geometry.ts` (paths on the 8 unit grid, colors), then run `taulit-ident-native` in each app: it regenerates
the Android splash icon and colors (`res/drawable/taulit_ident_mark.xml`, `res/values/taulit_ident.xml`), the xtool
launch images (`ios/Resources/taulit-launch@2x/@3x.png`) and, for release builds, `TaulitIdentMark.imageset` and
`LaunchScreen.storyboard`. The web markup is built from the same file on every build. Timing lives in `timeline.ts`.

## Native pieces in the app

- Android: `MainActivity.java` (splash: kept until the WebView can draw the first frame, at most 2.5 s, removed
  without an exit animation; `whenSplashGone` after its exit listener), `TaulitNativePlugin.java` (`identHandoff`:
  visual state callback, resolves once the splash is gone; `identLaunch`), `styles.xml`
  (`AppTheme.NoActionBarLaunch`)
- iOS needs no hand-off code: the launch screen stays until the app's first frame; the boot script starts the clock
  after two animation frames
- iOS: `AppDelegate.swift` / `SceneDelegate.swift` in `ios/Sources/TaulitApp/` and `ios/App/App/` (audio session,
  window background), `ios/Info.plist` `UILaunchScreen` + `ios/xtool.yml` resources
- `capacitor.config.ts` `backgroundColor`, `index.css` (the app's page background over it)
