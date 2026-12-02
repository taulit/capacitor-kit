import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * The system photo picker with a maximum, in the native shells: Android's photo picker (EXTRA_PICK_IMAGES_MAX,
 * android/app/src/main/java/de/taulit/app/PhotoPickerPlugin.java) and iOS's PHPicker (selectionLimit,
 * ios/Sources/TaulitApp/SceneDelegate.swift). The web's file input cannot be told a maximum; there the app cuts the
 * selection and says so (components/stones/photo-source.tsx).
 */
interface PhotoPickerPlugin {
  available(): Promise<{ available: boolean }>
  /** Up to `limit` photos; none when cancelled. Paths of copies in the app's cache. */
  pickImages(options: { limit: number }): Promise<{
    photos: { path: string; name: string; type: string }[]
  }>
}

const PhotoPicker = registerPlugin<PhotoPickerPlugin>('TaulitPhotos')

/** Whether the native picker can be used, known once the check below answered (false until then and on the web). */
let ready = false
let checked = false

/** Asks the shell once (Android before 11 has no such picker); call early, so the first tap already knows. */
export function checkPhotoPicker() {
  if (checked || !Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('TaulitPhotos'))
    return
  checked = true
  PhotoPicker.available().then(
    (r) => (ready = r.available),
    () => (ready = false),
  )
}

/** Whether `pickPhotos` opens the native picker (else the file input picks). */
export const photoPickerReady = () => ready

/** Opens the native picker for up to `limit` photos and reads the picked ones as files. */
export async function pickPhotos(limit: number): Promise<File[]> {
  const { photos } = await PhotoPicker.pickImages({ limit })
  return Promise.all(
    photos.map(async (p) => {
      const blob = await (await fetch(Capacitor.convertFileSrc(p.path))).blob()
      return new File([blob], p.name, { type: p.type || blob.type })
    }),
  )
}
