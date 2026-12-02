import { colors, LETTERS, MARK, PIECES, WORD, WORD_SCALE, WORD_TOP } from './geometry.ts'
import { FAILSAFE, HOLD, impactAt, TIMELINES, type Timeline } from './timeline.ts'

/**
 * The ident's HTML and CSS, built at build time (vite-plugin.ts inlines them into index.html, so the very first
 * paint shows the ident).
 *
 * Everything is laid out at the full size (`--u` px per logo unit, set by boot.ts from the viewport) and animated
 * with transform and opacity only, so it runs on the compositor while the app's JavaScript boots. The composition
 * starts scaled down by `--s0` to the native splash size and grows. A stroke is revealed by a box with
 * `overflow: hidden` sliding in while its content slides the same distance back: only the cutting edge moves.
 *
 * Without a mode class the overlay shows the first frame (= native splash) and nothing runs: boot.ts adds the class
 * only once that frame is on screen. `ti-full` / `ti-short` play, `ti-still` (reduced motion) shows the final frame.
 *
 * Decorative (aria-hidden; boot.ts makes the app inert below it). Failsafe: should the boot script never run (a
 * syntax error in an old WebView) or get stuck, the stylesheet alone hides the overlay and lets taps through after
 * FAILSAFE ms, longer than any ident lasts (HARD_CAP plus the fade). A mode class re-arms it (a new animation name
 * restarts it), so the wait for the native splash before the start never cuts the ident short.
 */

export const IDENT_ID = 'taulit-ident'

const u = (n: number) => `calc(var(--u)*${+n.toFixed(3)})`
/**
 * A time on the ident's clock: `--k` stretches every duration and delay (slow motion sets it to 8 on the overlay), so
 * the animations run at their normal rate on the same clock as the controller's timers. Never `playbackRate`: WebKit
 * hands transform and opacity animations to Core Animation, where a changed rate is unreliable (on iOS 18 the delays
 * came out 64 times longer at 1/8, so slow motion fell apart).
 */
const k = (time: string) => `calc(${time}*var(--k))`
const svg = (viewBox: string, body: string) =>
  `<svg viewBox="${viewBox}" aria-hidden="true">${body}</svg>`

const CHIPS = [
  [-14.4, -3.2, -90],
  [12, -7.2, 120],
  [-7.2, 8, 200],
  [16.8, 4.8, 60],
]

function html() {
  const scores = [-46, -14, 2]
    .map((y, i) => `<i class="ti-score ti-h ti-s${i}" style="top:calc(50% + ${u(y)})"></i>`)
    .join('')
  const pieces = PIECES.map(({ points, box: [x0, y0, x1, y1], dir }, i) => {
    const w = x1 - x0
    const h = y1 - y0
    return (
      `<div class="ti-cut ti-${dir} ti-p${i}" style="left:${u(x0)};top:${u(y0)};width:${u(w)};height:${u(h)}">` +
      svg(`${x0} ${y0} ${w} ${h}`, `<polygon points="${points}" fill="${colors.cream}"/>`) +
      '</div>'
    )
  }).join('')
  const chips = CHIPS.map(
    ([x, y, r]) => `<i class="ti-chip" style="--cx:${u(x!)};--cy:${u(y!)};--r:${r}deg"></i>`,
  ).join('')
  const letters = LETTERS.map(
    ([x, w, d], i) =>
      `<div class="ti-cut ti-y ti-l" style="left:${u(x * WORD_SCALE)};width:${u(w * WORD_SCALE)};--i:${i}">` +
      svg(
        `0 0 ${w} ${WORD.height}`,
        `<path d="${d}" fill="${colors.cream}" fill-rule="evenodd"/>`,
      ) +
      '</div>',
  ).join('')
  return (
    `<div id="${IDENT_ID}" aria-hidden="true"><div class="ti-stage"><div class="ti-comp">` +
    `${scores}<i class="ti-score ti-v ti-s3"></i>` +
    `<div class="ti-mark">${svg('0 0 128 128', `<path d="${MARK}" fill="${colors.scored}"/>`)}${pieces}${chips}</div>` +
    `<div class="ti-word">${letters}</div>` +
    '</div></div></div>'
  )
}

/** Per-mode timing variables. */
function timing(mode: 'full' | 'short', tl: Timeline) {
  const m = `.ti-${mode}`
  const rules = [`${m}{--g:${tl.grow}ms;--m:${impactAt(tl)}ms}`]
  tl.cuts.forEach(({ t, d }, i) => rules.push(`${m} .ti-p${i}{--t:${t}ms;--d:${d}ms}`))
  tl.scores.forEach((t, i) => rules.push(`${m} .ti-s${i}{--t:${t}ms}`))
  const { t, step, d } = tl.letters
  rules.push(`${m} .ti-l{--t:calc(${t}ms + var(--i)*${step}ms);--d:${d}ms}`)
  return rules.join('')
}

const EASE = 'cubic-bezier(.3,0,.2,1)'
const EXIT = 'cubic-bezier(.4,0,1,1)'
const play = ':is(.ti-full,.ti-short)'
const D = k('var(--d)')
/** a delay on the ident's clock, plus the warm-up's hold (`--h`, boot.ts) */
const at = (time: string) => `calc(${time}*var(--k) + var(--h))`
const T = at('var(--t)')

function css() {
  const r = `#${IDENT_ID}`
  return [
    `${r}{position:fixed;inset:0;z-index:2147483600;background:${colors.background};overflow:hidden;contain:strict;--k:1;--h:0s;` +
      'touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;' +
      `-webkit-touch-callout:none;animation:ti-failsafe 1ms ${k(`${FAILSAFE}ms`)} both}`,
    // playing (any class): the failsafe counts from the start
    `${r}[class]{animation-name:ti-failsafe-play}`,
    `${r}.ti-out{opacity:0;transition:opacity var(--x) ${EXIT}}`,
    `${r} *{box-sizing:border-box;margin:0;padding:0;border:0}`,
    `${r} svg{display:block;position:absolute;inset:0;width:100%;height:100%;overflow:visible}`,
    '.ti-stage,.ti-comp{position:absolute;inset:0}',
    `.ti-out .ti-stage{transform:scale(1.035);transition:transform var(--x) ${EXIT}}`,
    '.ti-comp{transform:scale(var(--s0))}',
    `.ti-mark{position:absolute;left:calc(50% - ${u(64)});top:calc(50% - ${u(64)});width:${u(128)};height:${u(128)}}`,
    '.ti-cut{position:absolute;overflow:hidden;opacity:0}',
    `.ti-word{position:absolute;left:calc(50% - ${u((WORD.width / 2) * WORD_SCALE)});top:calc(50% + ${u(WORD_TOP)});` +
      `width:${u(WORD.width * WORD_SCALE)};height:${u(WORD.height * WORD_SCALE)}}`,
    '.ti-word>.ti-l{top:0;height:100%}',
    `.ti-score{position:absolute;display:block;background:${colors.cream};opacity:0}`,
    '.ti-h{left:calc(50% - 100vmax);width:200vmax;height:1px;margin-top:-.5px}',
    '.ti-v{top:calc(50% - 100vmax);height:200vmax;left:50%;width:1px;margin-left:-.5px}',
    `.ti-chip{position:absolute;left:${u(62.8)};top:${u(111.2)};width:${u(2.4)};height:${u(2.4)};` +
      `background:${colors.cream};opacity:0;transform:rotate(45deg)}`,
    // warm-up (boot.ts): every animation runs (so the compositor sets up its layers) but waits in its first frame
    `${r}.ti-hold{--h:${HOLD / 1000}s}`,
    // final frame (reduced motion)
    '.ti-still .ti-cut{opacity:1}.ti-still .ti-comp{transform:none}',
    // playing
    `${play} .ti-comp{animation:ti-grow ${k('var(--g)')} cubic-bezier(.32,0,.12,1) var(--h) both}`,
    `${play} .ti-x{animation:ti-cx ${D} var(--e,${EASE}) ${T} both}`,
    `${play} .ti-x>svg{animation:ti-cxi ${D} var(--e,${EASE}) ${T} both}`,
    `${play} .ti-y{animation:ti-cy ${D} var(--e,${EASE}) ${T} both}`,
    `${play} .ti-y>svg{animation:ti-cyi ${D} var(--e,${EASE}) ${T} both}`,
    // the cutting edge: a bright hairline riding on the moving clip edge
    `${play} .ti-cut::after{content:"";position:absolute;background:#fff;opacity:0;` +
      `animation:ti-glint ${k('(var(--d) + 90ms)')} linear ${T} both}`,
    `${play} .ti-x::after{top:0;bottom:0;right:0;width:1.5px}`,
    `${play} .ti-y::after{left:0;right:0;bottom:0;height:1.5px}`,
    // the stem accelerates: driven down
    '.ti-p4{--e:cubic-bezier(.7,0,.9,.5)}',
    `${play} .ti-mark{animation:ti-impact ${k('170ms')} cubic-bezier(.2,.8,.3,1) ${at('var(--m)')} both}`,
    `${play} .ti-chip{animation:ti-chip ${k('340ms')} cubic-bezier(.1,.6,.3,1) ${at('(var(--m) + 5ms)')} both}`,
    `.ti-full .ti-h{animation:ti-score ${k('640ms')} cubic-bezier(.2,.7,.2,1) ${T} both}`,
    `.ti-full .ti-v{animation:ti-score-v ${k('640ms')} cubic-bezier(.2,.7,.2,1) ${T} both}`,
    timing('full', TIMELINES.full),
    timing('short', TIMELINES.short),
    '@keyframes ti-failsafe{to{visibility:hidden;pointer-events:none}}',
    '@keyframes ti-failsafe-play{to{visibility:hidden;pointer-events:none}}',
    '@keyframes ti-grow{from{transform:scale(var(--s0))}to{transform:none}}',
    '@keyframes ti-cx{0%{transform:translateX(-100%);opacity:0}.1%{opacity:1}to{transform:none;opacity:1}}',
    '@keyframes ti-cxi{from{transform:translateX(100%)}to{transform:none}}',
    '@keyframes ti-cy{0%{transform:translateY(-100%);opacity:0}.1%{opacity:1}to{transform:none;opacity:1}}',
    '@keyframes ti-cyi{from{transform:translateY(100%)}to{transform:none}}',
    '@keyframes ti-score{0%{transform:scaleX(0);opacity:0}12%{opacity:.22}45%{transform:none;opacity:.22}to{transform:none;opacity:0}}',
    '@keyframes ti-score-v{0%{transform:scaleY(0);opacity:0}12%{opacity:.16}45%{transform:none;opacity:.16}to{transform:none;opacity:0}}',
    '@keyframes ti-glint{0%{opacity:0}6%,70%{opacity:.85}to{opacity:0}}',
    `@keyframes ti-impact{40%{transform:translateY(${u(1.28)})}}`,
    '@keyframes ti-chip{0%{opacity:0;transform:rotate(45deg)}8%{opacity:1;transform:rotate(45deg)}' +
      'to{opacity:0;transform:translate(var(--cx),var(--cy)) rotate(var(--r)) scale(.6)}}',
  ].join('')
}

/** The overlay's markup and stylesheet. */
export const identMarkup = () => ({ html: html(), css: css() })
