import { afterEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  feedback: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  choose: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  preview: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  release: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  pickImages: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  available: vi.fn<() => boolean>(() => true),
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    isPluginAvailable: native.available,
    convertFileSrc: (path: string) => 'https://localhost' + path,
  },
  registerPlugin: () => native,
}))
import { chooseAction, feedback, photoPreview } from './controls.ts'
import { pickPhotos, preparedPhoto } from './photo-picker.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('native controls', () => {
  it('distinguishes dismissal from a missing plugin and keeps older web bundles usable', async () => {
    native.choose.mockResolvedValueOnce({ index: -1 })
    expect(await chooseAction(['One'], 'Cancel')).toBe(-1)
    native.available.mockReturnValue(false)
    expect(await chooseAction(['One'], 'Cancel')).toBeUndefined()
    feedback()
    expect(native.feedback).not.toHaveBeenCalled()
    expect(await photoPreview('/picked/photo', 400)).toBeUndefined()
    expect(native.preview).not.toHaveBeenCalled()
  })
  it('releases temporary files even on failed reads', async () => {
    native.preview.mockResolvedValue({ path: '/picked/preview-1.jpg' })
    native.release.mockResolvedValue(undefined)
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('gone')))
    expect(await photoPreview('/picked/1.jpg', 400)).toBeUndefined()
    expect(native.release).toHaveBeenCalledWith({ path: '/picked/preview-1.jpg' })
  })
  it('preserves order and distinguishes prepared JPEGs from originals', async () => {
    native.pickImages.mockResolvedValue({
      photos: [
        { path: '/picked/1.heic', type: 'image/heic', name: '1.heic' },
        { path: '/picked/2.png', type: 'image/png', name: '2.png' },
      ],
    })
    native.preview.mockResolvedValue({ path: '/picked/preview-1.jpg' })
    native.release.mockResolvedValue(undefined)
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response('one', { headers: { 'content-type': 'image/jpeg' } }))
        .mockResolvedValueOnce(new Response('two')),
    )
    const files = await pickPhotos(2, { maxSide: 2048 })
    expect(files.map(preparedPhoto)).toEqual([true, false])
    expect(await Promise.all(files.map((file) => file.text()))).toEqual(['one', 'two'])
    expect(native.preview).toHaveBeenCalledExactlyOnceWith({ path: '/picked/1.heic', side: 2048 })
  })
})
