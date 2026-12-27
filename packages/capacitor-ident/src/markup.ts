import { LOOKS, type GestureName } from './looks.ts'
import { FAILSAFE, FAILSAFE_RUNNING } from './timeline.ts'

export const IDENT_ID = 'taulit-ident'

/**
 * The overlay and its stylesheet, built at build time (vite-plugin.ts inlines them into index.html): the ground until
 * the boot script has drawn the sign, in the same first paint. Decorative (aria-hidden; boot.ts makes the app inert
 * below it). `ti-run` is set once the boot script runs, which restarts the failsafe under another name.
 */
export function identMarkup(gesture: GestureName) {
  const r = `#${IDENT_ID}`
  const { light, dark } = LOOKS[gesture]
  return {
    html: `<div id="${IDENT_ID}" data-gesture="${gesture}" aria-hidden="true"><canvas></canvas></div>`,
    css: [
      `${r}{position:fixed;inset:0;z-index:2147483600;background:${light.ground};overflow:hidden;contain:strict;`,
      'touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;',
      `-webkit-touch-callout:none;animation:ti-failsafe 1ms ${FAILSAFE}ms both}`,
      `@media(prefers-color-scheme:dark){${r}{background:${dark.ground}}}`,
      `${r}.ti-run{background:none;animation:ti-failsafe-run 1ms ${FAILSAFE_RUNNING}ms both}`,
      `${r} canvas{position:absolute;left:0;top:0;width:100%;height:100%}`,
      '@keyframes ti-failsafe{to{visibility:hidden;pointer-events:none}}',
      '@keyframes ti-failsafe-run{to{visibility:hidden;pointer-events:none}}',
    ].join(''),
  }
}
