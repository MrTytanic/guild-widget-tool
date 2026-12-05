export function parseGuildId(input: string): string | null {
  const value = input.trim()
  const url = /^https:\/\/discord\.com\/api\/(?:v\d+\/)?guilds\/(\d+)\/widget\.json(?:[?#].*)?$/i.exec(value)
  const id = url?.[1] ?? value
  return /^[1-9]\d{16,19}$/.test(id) && BigInt(id) <= 18446744073709551615n ? id : null
}

export { fetchWidget, WidgetError } from './runtime.js'
