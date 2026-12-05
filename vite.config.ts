import react from '@vitejs/plugin-react'
import { defineConfig, minifySync } from 'vite'
import type { Plugin } from 'vite'

function embedTemplates(): Plugin {
  return {
    name: 'guild-widget-embed',
    enforce: 'pre',
    transform(source, id) {
      const format = /\/widget\/runtime\.js\?embed=(compact|readable)$/.exec(id)?.[1]
      if (!format) return

      const exportIndex = source.lastIndexOf('\nexport {')
      if (exportIndex < 0) this.error('The widget runtime must end with its module exports.')
      const runtime = source.slice(0, exportIndex)
        .replace(/^[ \t]*\/\*\*[^\n]+\*\/\r?\n/gm, '')
        .trim()
      const template = `(() => {
${runtime}

mountWidget(...__WIDGET_ARGS__);
})();`
      if (format === 'readable') return `export default ${JSON.stringify(template)}`

      const result = minifySync('guild-widget-embed.js', template, { mangle: true })
      if (result.errors.length || !result.code.includes('...__WIDGET_ARGS__')) {
        this.error('Could not produce the compact widget template.')
      }
      return `export default ${JSON.stringify(result.code)}`
    },
  }
}

// Pages serves static files, so use a production-only meta policy for the editor.
const editorPolicy: Plugin = {
  name: 'guild-widget-csp',
  apply: 'build',
  transformIndexHtml() {
    return [{
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' https:; connect-src https://discord.com; base-uri 'none'; form-action 'none'; object-src 'none'",
      },
      injectTo: 'head-prepend',
    }]
  },
}

export default defineConfig({
  plugins: [embedTemplates(), editorPolicy, react()],
  base: '/guild-widget-tool/',
  build: { sourcemap: false, modulePreload: { polyfill: false } },
})
