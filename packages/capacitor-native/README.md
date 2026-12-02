# @taulit/capacitor-native

JavaScript side of the native helpers taulit apps need beyond the official Capacitor plugins:

- `TaulitNative` (Android): predictive back events for the page stack (`setBackEnabled`, `backStarted` /
  `backProgress` / `backCancelled` / `backInvoked`), the ident's splash hand-off, `pushConfigured()`.
- `pickPhotos()` / `checkPhotoPicker()` / `photoPickerReady()`: the system photo picker with a selection limit
  (Android Photo Picker, iOS PHPicker), plugin `TaulitPhotos`.
- `platform`: `Capacitor.getPlatform()`.

The native code (`TaulitNativePlugin.java`, `PhotoPickerPlugin.java`, the iOS picker in `SceneDelegate.swift`) still
lives in the app; the taulit boilerplate ships it. Moving it into this package as a real Capacitor plugin is planned.
