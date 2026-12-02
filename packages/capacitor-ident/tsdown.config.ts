import { defineConfig } from 'tsdown'

export default defineConfig([
  // the app's side (browser) and the Vite plugin (Node)
  { entry: ['src/index.ts'], platform: 'browser', target: 'es2022', dts: true },
  {
    entry: ['src/vite-plugin.ts'],
    platform: 'node',
    target: 'node22',
    dts: true,
    fixedExtension: false,
    clean: false,
  },
  {
    entry: { generate: 'src/native/generate.ts' },
    platform: 'node',
    target: 'node22',
    fixedExtension: false,
    clean: false,
  },
  // the boot script: one classic script for the oldest WebViews Capacitor 8 runs on (Android System WebView 60,
  // iOS 15 Safari); the Vite plugin inlines it into index.html
  {
    entry: { boot: 'src/boot.ts' },
    format: 'iife',
    globalName: 'taulitIdentBoot',
    platform: 'browser',
    target: ['chrome60', 'safari15'],
    minify: true,
    clean: false,
  },
])
