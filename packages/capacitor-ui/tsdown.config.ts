import { defineConfig } from 'tsdown'

export default defineConfig({
  // the photo viewer is its own entry, so an app can load it lazily (a chunk of its own)
  entry: ['src/index.ts', 'src/photo-viewer.tsx'],
  platform: 'browser',
  target: 'es2022',
  dts: true,
})
