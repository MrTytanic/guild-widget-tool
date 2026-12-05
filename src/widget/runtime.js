/** @typedef {import('./config').WidgetConfig} WidgetConfig */
/** @typedef {{ id: string, name: string }} Channel */
/** @typedef {{ name: string, avatar: string, status: string, activity: string, channelId: string }} Member */
/** @typedef {{ name: string, online: number, invite: string, icon: string, banner: string, channels: Channel[], members: Member[] }} WidgetData */

class WidgetError extends Error {
  /** @param {string} message @param {number} [retryAfter] */
  constructor(message, retryAfter = 0) {
    super(message)
    this.retryAfter = retryAfter
  }
}

/** @param {unknown} value */
function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? /** @type {Record<string, unknown>} */ (value) : {}
}

/** @param {unknown} value */
function string(value) {
  return typeof value === 'string' ? value.slice(0, 256) : ''
}

/** @param {unknown} value */
function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return ''
  if (Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return ''
  try {
    const input = value.trim()
    if (!/^https:\/\//i.test(input)) return ''
    const url = new URL(input)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch {
    // Empty and malformed URLs are omitted.
  }
  return ''
}

/** @param {unknown} value */
function avatarUrl(value) {
  const href = httpsUrl(value)
  if (!href) return ''
  const { hostname, port } = new URL(href)
  return !port && ['cdn.discordapp.com', 'media.discordapp.net'].includes(hostname) ? href : ''
}

/** @param {Response} response @param {number} limit */
async function boundedJson(response, limit) {
  const reader = response.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder()
  let bytes = 0
  let json = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return JSON.parse(json + decoder.decode())
      bytes += value.byteLength
      if (bytes > limit) {
        void reader.cancel().catch(() => {})
        return null
      }
      json += decoder.decode(value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
}

/** @param {Response} response */
async function retrySeconds(response) {
  const body = record(await boundedJson(response, 8192).catch(() => null))
  const header = response.headers.get('Retry-After')
  const headerSeconds = header && Number.isNaN(Number(header))
    ? (Date.parse(header) - Date.now()) / 1000 : Number(header)
  const bodySeconds = typeof body.retry_after === 'number' ? body.retry_after : 0
  const seconds = Math.max(
    Number.isFinite(headerSeconds) ? headerSeconds : 0,
    Number.isFinite(bodySeconds) ? bodySeconds : 0,
  )
  return seconds > 0 ? Math.min(Math.ceil(seconds), Math.floor(Number.MAX_SAFE_INTEGER / 1000)) : 60
}

/** @param {unknown} value */
function parseInvite(value) {
  const href = httpsUrl(value)
  if (!href) return null
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.port) return null
  const code = url.hostname === 'discord.gg'
    ? /^\/([a-z\d_-]{1,128})\/?$/i.exec(url.pathname)?.[1]
    : ['discord.com', 'www.discord.com', 'discordapp.com', 'www.discordapp.com'].includes(url.hostname)
      ? /^\/invite\/([a-z\d_-]{1,128})\/?$/i.exec(url.pathname)?.[1]
      : undefined
  return code ? { href, code } : null
}

/** @param {unknown} value @param {string} id @param {'icons' | 'banners'} kind */
function guildImage(value, id, kind) {
  const hash = string(value)
  if (!/^(?:a_)?[a-f\d]{32}$/i.test(hash)) return ''
  const size = kind === 'icons' ? 1536 : 512
  return 'https://cdn.discordapp.com/' + kind + '/' + id + '/' + hash + '.webp?size=' + size
}

let inviteRetryAt = 0

/** @param {unknown} value @param {string} id @param {AbortSignal} [signal] */
async function resolveInvite(value, id, signal) {
  const invite = parseInvite(value)
  const empty = { invite: '', icon: '', banner: '' }
  if (!invite) return empty

  const fallback = { ...empty, invite: invite.href }
  if (Date.now() < inviteRetryAt) return fallback

  try {
    const timeout = AbortSignal.timeout(3000)
    const response = await fetch('https://discord.com/api/v10/invites/' + encodeURIComponent(invite.code), {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    })
    if (response.status === 429) {
      inviteRetryAt = Math.max(inviteRetryAt, Date.now() + (await retrySeconds(response)) * 1000)
    }
    if (response.status === 404) return empty
    if (!response.ok) return fallback

    const metadata = record(await boundedJson(response, 131072))
    const guild = record(metadata.guild)
    const expiresAt = Date.parse(string(metadata.expires_at))
    if (expiresAt <= Date.now() || (typeof guild.id === 'string' && guild.id !== id)) {
      return empty
    }
    if (guild.id !== id) return fallback
    return {
      invite: invite.href,
      icon: guildImage(guild.icon, id, 'icons'),
      banner: guildImage(guild.banner, id, 'banners'),
    }
  } catch {
    // Invite metadata may be unavailable even when the widget endpoint works.
    return fallback
  }
}

/** @param {string} id @param {AbortSignal} [signal] @param {string} [override] @returns {Promise<WidgetData>} */
async function fetchWidget(id, signal = AbortSignal.timeout(15000), override) {
  let response
  try {
    if (!/^[1-9]\d{16,19}$/.test(id)) throw new WidgetError('Invalid guild ID.')
    response = await fetch('https://discord.com/api/guilds/' + id + '/widget.json', {
      signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    })
  } catch (error) {
    if (signal.aborted || error instanceof WidgetError) throw error
    throw new WidgetError('Could not reach Discord. Check your connection and try again.')
  }

  if (response.status === 429) {
    const wait = await retrySeconds(response)
    throw new WidgetError('Discord is rate limiting requests. Try again in ' + wait + ' seconds.', wait * 1000)
  }
  if (response.status === 403) throw new WidgetError('This server has its widget disabled.')
  if (response.status === 404) throw new WidgetError('Discord could not find this server. Check the guild ID.')
  if (!response.ok) throw new WidgetError('Discord is temporarily unavailable. Try again later.')

  const data = record(await boundedJson(response, 1048576).catch((error) => {
    if (signal.aborted) throw error
    return null
  }))
  if (typeof data.name !== 'string' || !Number.isSafeInteger(data.presence_count) || Number(data.presence_count) < 0) {
    throw new WidgetError('Discord returned an invalid widget response.')
  }

  const manual = parseInvite(override)
  const automatic = parseInvite(data.instant_invite)
  const sameInvite = manual && manual.code === automatic?.code
  const [invite, manualInvite] = await Promise.all([
    sameInvite ? resolveInvite(override, id, signal) : resolveInvite(data.instant_invite, id, signal),
    manual && !sameInvite ? resolveInvite(override, id, signal) : null,
  ])
  const widget = {
    name: string(data.name),
    online: Number(data.presence_count),
    ...invite,
    channels: Array.isArray(data.channels) ? data.channels.slice(0, 128).map((entry) => {
      const channel = record(entry)
      return { id: string(channel.id), name: string(channel.name) }
    }).filter((channel) => channel.id && channel.name) : [],
    members: Array.isArray(data.members) ? data.members.slice(0, 256).map((entry) => {
      const member = record(entry)
      return {
        name: string(member.username), avatar: avatarUrl(member.avatar_url),
        status: string(member.status), activity: string(record(member.game).name),
        channelId: string(member.channel_id),
      }
    }).filter((member) => member.name) : [],
  }
  return manualInvite ? applyInviteOverride(widget, manualInvite) : widget
}

/** @param {WidgetData} data @param {{ invite: string, icon: string, banner: string }} override */
function applyInviteOverride(data, override) {
  return {
    ...data,
    invite: override.invite || data.invite,
    icon: override.icon || data.icon,
    banner: override.banner || data.banner,
  }
}

/** @param {string} tag @param {string} [className] @param {string} [label] */
function element(tag, className = '', label = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (label) node.textContent = label
  return node
}

/** @param {string} url @param {string} className */
function picture(url, className) {
  const image = document.createElement('img')
  image.className = className
  image.alt = ''
  image.referrerPolicy = 'no-referrer'
  image.addEventListener('error', () => image.remove(), { once: true })
  image.src = url
  return image
}

/** @param {string} hex */
function buttonText(hex) {
  if (hex.toUpperCase() === '#E5B567') return '#141413'
  const rgb = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? '#000' : '#fff'
}

/** @param {ShadowRoot} root @param {string} css @param {WidgetConfig} config @param {WidgetData | null} data @param {string} [message] @param {string} [nonce] */
function renderWidget(root, css, config, data, message = '', nonce = '') {
  const style = document.createElement('style')
  if (nonce) style.nonce = nonce
  style.textContent = css
  const widget = element('section', 'widget')
  widget.setAttribute('aria-label', 'Discord server widget')
  widget.setAttribute('part', 'widget')
  const properties = {
    background: config.background, text: config.text, accent: config.accent, border: config.border,
    ...(config.showJoin && { button: config.button, 'button-text': buttonText(config.button) }),
    width: config.width + 'px',
    height: config.height + 'px', padding: config.padding + 'px', radius: config.radius + 'px',
    size: config.fontSize + 'px',
    font: config.fontFamily === 'System UI' ? 'system-ui, sans-serif' :
      config.fontFamily === 'Monospace' ? 'monospace' : '"' + config.fontFamily + '", ' +
      (config.fontFamily === 'Georgia' ? 'serif' : 'sans-serif'),
  }
  for (const [key, value] of Object.entries(properties)) widget.style.setProperty('--' + key, value)
  const scrollTop = root.querySelector('.scroll')?.scrollTop ?? 0
  const scroll = element('div', 'scroll')
  widget.append(scroll)
  const banner = httpsUrl(config.banner) || data?.banner
  if (banner) scroll.append(picture(banner, 'banner'))

  if (!data) {
    const state = element('p', 'message', message || 'Waiting for server data…')
    state.setAttribute('role', 'status')
    scroll.append(state)
    root.replaceChildren(style, widget)
    return
  }

  const logo = httpsUrl(config.logo) || data.icon
  if (logo || config.showName || config.showOnline) {
    const header = element('header', 'server')
    if (logo) header.append(picture(logo, 'logo'))
    const info = element('div')
    if (config.showName) info.append(element('h2', 'name', data.name))
    if (config.showOnline) {
      const online = element('p', 'online', data.online.toLocaleString() + ' online')
      online.prepend(element('span', 'dot online-dot'))
      info.append(online)
    }
    header.append(info)
    scroll.append(header)
  }

  if (config.showChannels && data.channels.length) {
    const channels = element('ul', 'list')
    for (const channel of data.channels) {
      const count = data.members.filter((member) => member.channelId === channel.id).length
      const row = element('li', 'row', channel.name)
      if (count) row.append(element('span', 'count', String(count)))
      channels.append(row)
    }
    scroll.append(element('h3', 'label', 'Voice channels'), channels)
  }

  if (config.showMembers && data.members.length) {
    const members = element('ul', 'list')
    for (const member of data.members) {
      const row = element('li', 'row')
      if (config.showAvatars && member.avatar) row.append(picture(member.avatar, 'avatar'))
      if (config.showStatuses && ['online', 'idle', 'dnd', 'offline'].includes(member.status)) {
        const status = element('span', 'dot ' + member.status + '-dot')
        const label = member.status === 'dnd' ? 'Do not disturb' : member.status
        status.setAttribute('role', 'img')
        status.setAttribute('aria-label', label)
        status.title = label
        row.append(status)
      }
      const info = element('div', 'member')
      info.append(element('div', 'member-name', member.name))
      if (config.showActivities && member.activity) info.append(element('div', 'activity', member.activity))
      row.append(info)
      members.append(row)
    }
    scroll.append(element('h3', 'label', 'Members'), members)
  }

  if (message) {
    const state = element('p', 'message', message)
    state.setAttribute('role', 'status')
    scroll.append(state)
  }
  const inviteUrl = parseInvite(data.invite)?.href
  if (config.showJoin && inviteUrl) {
    const footer = element('footer', 'footer')
    const join = document.createElement('a')
    join.className = 'join'
    join.href = inviteUrl
    join.target = '_blank'
    join.rel = 'noopener noreferrer'
    join.textContent = config.joinText?.trim() || 'Join server'
    footer.append(join)
    widget.append(footer)
  }
  root.replaceChildren(style, widget)
  scroll.scrollTop = scrollTop
}

/** @param {HTMLElement | null} host @param {string} css @param {WidgetConfig} config @param {string} id @param {string} [nonce] */
function mountWidget(host, css, config, id, nonce) {
  if (!host || !host.isConnected || host.shadowRoot) return
  const root = host.attachShadow({ mode: 'open' })
  const lifetime = new AbortController()
  /** @type {WidgetData | null} */
  let data = null
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  const interval = 300_000

  const observer = new MutationObserver(() => {
    if (!host.isConnected) stop()
  })
  observer.observe(document, { childList: true, subtree: true })
  const containingRoot = host.getRootNode()
  if (containingRoot !== document) observer.observe(containingRoot, { childList: true, subtree: true })

  function stop() {
    lifetime.abort()
    observer.disconnect()
    clearTimeout(timer)
  }

  /** @param {number} deadline */
  function schedule(deadline) {
    const remaining = deadline - Date.now()
    timer = setTimeout(() => {
      if (!host?.isConnected) { stop(); return }
      if (Date.now() < deadline) schedule(deadline)
      else void refresh()
    }, Math.max(0, Math.min(remaining, 2_147_483_647)))
  }

  async function refresh(initial = false) {
    let delay = interval
    try {
      if (initial || document.visibilityState !== 'hidden') {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(15000)])
        data = await fetchWidget(id, signal, config.inviteUrl)
        if (host?.isConnected && !lifetime.signal.aborted) renderWidget(root, css, config, data, '', nonce)
      }
    } catch (error) {
      if (lifetime.signal.aborted || !host?.isConnected) return
      const message = error instanceof WidgetError ? error.message : 'Discord could not be reached in time.'
      if (error instanceof WidgetError) delay = Math.max(interval, error.retryAfter)
      renderWidget(root, css, config, data, message + ' The widget will retry automatically.', nonce)
    }
    if (host?.isConnected && !lifetime.signal.aborted) schedule(Date.now() + delay)
    else stop()
  }

  renderWidget(root, css, config, null, 'Loading Discord server…', nonce)
  void refresh(true)
}

export { fetchWidget, WidgetError, renderWidget, mountWidget, resolveInvite, applyInviteOverride, httpsUrl, parseInvite }
