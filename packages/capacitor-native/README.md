# @taulit/capacitor-native

Run `cap sync` and rebuild both shells to register `TaulitControls` (SwiftPM and Android Kotlin).
Apps with their own picker and back plugins can import `@taulit/capacitor-native/controls` alone.

- `feedback(kind)` requests a selection, hold, confirmation or error haptic without blocking the interaction.
- `chooseAction(items, cancel)` presents system choices. It returns a zero-based index, -1 on cancellation or undefined for the app's fallback. A selection may outlive user activation for HTML capture inputs.
- `photoPreview(path, side)` downsamples a picker cache file and releases the temporary JPEG after reading it. Keep the original for editing. If unavailable, use the normal decoder.
- `pickPhotos(limit, { maxSide })` prepares supported uploads sequentially. Omit the option for full-resolution inputs.

The existing shell supplies these integrations:

- `TaulitNative` (Android): predictive back events for the page stack (`setBackEnabled`, `backStarted` /
  `backProgress` / `backCancelled` / `backInvoked`), the ident's splash hand-off, `pushConfigured()`.
- `pickPhotos()` / `checkPhotoPicker()` / `photoPickerReady()`: the system photo picker with a selection limit
  (Android Photo Picker, iOS PHPicker), plugin `TaulitPhotos`.
- `platform`: `Capacitor.getPlatform()`.
