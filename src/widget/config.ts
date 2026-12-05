import { httpsUrl, parseInvite } from './runtime.js'

export const fonts = ['System UI', 'Arial', 'Georgia', 'Verdana', 'Trebuchet MS', 'Monospace'] as const

export const defaultConfig = {
  background: '#191919', text: '#F0EEE8', accent: '#E5B567',
  border: '#363636', button: '#E5B567',
  width: 360, height: 460, padding: 20, radius: 18,
  fontFamily: 'System UI' as (typeof fonts)[number], fontSize: 14,
  logo: '', banner: '', inviteUrl: '', joinText: 'Join server',
  showName: true, showOnline: true, showMembers: true, showAvatars: true,
  showStatuses: true, showActivities: true, showChannels: true, showJoin: true,
}

export type WidgetConfig = typeof defaultConfig

export const colors = {
  background: 'Background', text: 'Text', accent: 'Accent', border: 'Border', button: 'Button',
} as const

export const sizes = {
  width: ['Width', 180, 1200], height: ['Height', 120, 1200], padding: ['Padding', 0, 48],
  radius: ['Radius', 0, 48], fontSize: ['Font size', 10, 32],
} as const

export const visibility = {
  showName: 'Server name', showOnline: 'Online count', showMembers: 'Members',
  showAvatars: 'Avatars', showStatuses: 'Statuses', showActivities: 'Activities',
  showChannels: 'Voice channels', showJoin: 'Join button',
} as const

export const hexColor = /^#[\da-f]{6}$/i

export function readConfig(value: unknown): WidgetConfig {
  const config = { ...defaultConfig }
  if (!isConfigRecord(value)) return config
  const stored = value as Record<string, unknown>
  const own = (key: string): unknown => Object.getOwnPropertyDescriptor(stored, key)?.value
  for (const key of Object.keys(colors) as (keyof typeof colors)[]) {
    const entry = own(key)
    if (typeof entry === 'string' && hexColor.test(entry)) config[key] = entry
  }
  for (const key of Object.keys(sizes) as (keyof typeof sizes)[]) {
    const entry = own(key)
    const [, min, max] = sizes[key]
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      config[key] = Math.max(min, Math.min(max, Math.round(entry)))
    }
  }
  for (const key of Object.keys(visibility) as (keyof typeof visibility)[]) {
    const entry = own(key)
    if (typeof entry === 'boolean') config[key] = entry
  }
  config.logo = httpsUrl(own('logo'))
  config.banner = httpsUrl(own('banner'))
  config.inviteUrl = parseInvite(own('inviteUrl'))?.href ?? ''
  const joinText = own('joinText')
  if (typeof joinText === 'string') config.joinText = joinText.slice(0, 256)
  const family = fonts.find((font) => font === own('fontFamily'))
  if (family) config.fontFamily = family
  return config
}

function isConfigRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function readSavedConfig(key: string, legacyKey: string): WidgetConfig {
  const current = readStorage(key)
  return readConfig(isConfigRecord(current) ? current : readStorage(legacyKey))
}

export function readStorage(key: string): unknown {
  try {
    const value = localStorage.getItem(key)
    return value && value.length <= 16384 ? JSON.parse(value) : null
  } catch {
    return null
  }
}

export function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The editor still works when storage is unavailable.
  }
}
