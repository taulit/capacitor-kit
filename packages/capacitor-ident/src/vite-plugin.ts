import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import type { GestureName } from './looks.ts'
import { identMarkup } from './markup.ts'

/**
 * The boot script (boot.ts and what it imports) as one minified classic script, built with the package for the
 * oldest WebViews Capacitor 8 runs on (Android System WebView 60, its minWebViewVersion default; iOS 15 Safari): a
 * syntax error there would leave nothing to end the ident but the stylesheet's failsafe. See tsdown.config.ts.
 */
const bootScript = () => readFileSync(new URL('./boot.iife.js', import.meta.url), 'utf8').trim()

/**
 * Inlines the ident (overlay markup, stylesheet, boot script) at the top of the app's index.html, so the first
 * paint already shows it. Other pages (e2e fixtures) stay untouched.
 */
export function taulitIdent({ gesture }: { gesture: GestureName }): Plugin {
  let script: string | undefined
  return {
    name: 'taulit-ident',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.path !== '/index.html') return html
        script ??= bootScript()
        const { html: markup, css } = identMarkup(gesture)
        // the script must stay a classic script: it runs while the page is parsed
        const js = script.replaceAll('</script', '<\\/script')
        if (!html.includes('<body>')) throw new Error('taulit ident: index.html has no <body>')
        return html
          .replace('</head>', `<style>${css}</style></head>`)
          .replace('<body>', `<body>${markup}<script>${js}</script>`)
      },
    },
  }
}
