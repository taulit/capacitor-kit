import { photoPreview } from './controls.ts'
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
export async function pickPhotos(limit: number, options?: { maxSide: number }): Promise<File[]> {
  const { photos } = await PhotoPicker.pickImages({ limit })
  const files: File[] = []
  // Bound memory use without changing selection order. Preserve transparency and animations.
  for (const p of photos) {
    if (options && /^image\/(jpeg|heic|heif)$/i.test(p.type)) {
      const preview = await photoPreview(p.path, options.maxSide)
      if (preview) {
        const file = new File([preview], 'photo.jpg', { type: 'image/jpeg' })
        prepared.add(file)
        files.push(file)
        continue
      }
    }
    const response = await fetch(Capacitor.convertFileSrc(p.path))
    if (!response.ok) throw new Error('Picked photo unavailable')
    const blob = await response.blob()
    files.push(new File([blob], p.name, { type: p.type || blob.type }))
  }
  return files
}

const prepared = new WeakSet<File>()
/** Only files encoded without source metadata by our native decoder. */
export const preparedPhoto = (file: File) => prepared.has(file)
