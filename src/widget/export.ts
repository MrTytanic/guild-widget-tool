import compactScript from './runtime.js?embed=compact'
import compactCss from './widget.css?inline'
import { readConfig } from './config'
import type { WidgetConfig } from './config'
import { parseGuildId } from './api'

export type EmbedFormat = 'compact' | 'readable'
export type EmbedTemplate = { script: string, css: string }

function scriptValue(value: unknown, space = 0) {
  return JSON.stringify(value, null, space).replace(/[<\u2028\u2029]/g, (character) =>
    '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'))
}

function compactConfig(config: WidgetConfig) {
  const result: Partial<WidgetConfig> = { ...config }
  for (const key of ['logo', 'banner', 'inviteUrl'] as const) {
    if (!result[key]?.trim()) delete result[key]
  }
  if (!result.showMembers) {
    delete result.showAvatars
    delete result.showStatuses
    delete result.showActivities
  }
  if (!result.showJoin) delete result.button
  if (!result.showJoin || !result.joinText?.trim() || result.joinText === 'Join server') {
    delete result.joinText
  }
  for (const [key, value] of Object.entries(result)) {
    if (value === false) delete result[key as keyof WidgetConfig]
  }
  return result
}

export function generateEmbed(id: string, config: WidgetConfig, readable?: EmbedTemplate) {
  // currentScript identifies each instance even when several snippets share the same page.
  if (parseGuildId(id) !== id) return ''
  const settings = readConfig(config)
  const host = 'document.currentScript.previousElementSibling'
  const nonce = 'document.currentScript.nonce'
  const widgetId = scriptValue(id)
  if (readable) {
    const css = readable.css.replace(/[\\`<$]/g, (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'))
    const script = readable.script.replace('...__WIDGET_ARGS__', () =>
      [host, '`\n' + css + '`', scriptValue(settings, 2), widgetId, nonce].join(',\n'))
    return `<div></div>\n<script>\n${script}\n</script>`
  }

  const script = compactScript.replace('...__WIDGET_ARGS__', () =>
    [host, scriptValue(compactCss), scriptValue(compactConfig(settings)), widgetId, nonce].join(','))
  return `<div></div><script>${script}</script>`
}
