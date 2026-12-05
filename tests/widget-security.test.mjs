import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { createServer } from 'vite'

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
})
after(() => vite.close())

const { generateEmbed } = await vite.ssrLoadModule('/src/widget/export.ts')
const { defaultConfig, readConfig, readSavedConfig } = await vite.ssrLoadModule('/src/widget/config.ts')
const { fetchWidget } = await vite.ssrLoadModule('/src/widget/runtime.js')
const readable = await vite.ssrLoadModule('/src/widget/readable-embed.ts')
const id = '399812551963049995'
const markup = '</script><img src="example"> " \' ; } { \u2028\u2029'
const invite = 'https://discord.gg/example'

class Element {
  children = []
  style = new Map()
  isConnected = true

  constructor(tag) {
    this.tag = tag
    this.style.setProperty = this.style.set.bind(this.style)
  }

  append(...children) { this.children.push(...children) }
  prepend(child) { this.children.unshift(child) }
  replaceChildren(...children) { this.children = children }
  setAttribute(key, value) { this[key] = value }
  addEventListener() {}
  getRootNode() { return this.document }

  attachShadow() {
    this.shadowRoot = new Element('shadow')
    return this.shadowRoot
  }

  querySelector(selector) {
    return this.find(node => '.' + node.className === selector)
  }

  find(predicate) {
    if (predicate(this)) return this
    for (const child of this.children) {
      const match = child.find(predicate)
      if (match) return match
    }
  }
}

function startEmbed(embed, fetch) {
  assert.equal((embed.match(/<\/script>/gi) ?? []).length, 1)
  const script = embed.split('<script>')[1].split('</script>')[0]
  const host = new Element('div')
  const document = {
    currentScript: { previousElementSibling: host, nonce: 'fixture-nonce' },
    createElement: tag => new Element(tag),
    visibilityState: 'visible',
  }
  host.document = document
  let observe
  let disconnected = false
  const schedules = new Map()

  runInNewContext(script, {
    document, fetch, URL, TextDecoder, AbortController, AbortSignal,
    MutationObserver: class {
      constructor(callback) { observe = callback }
      observe() {}
      disconnect() { disconnected = true }
    },
    setTimeout(callback, delay) {
      const token = Symbol()
      schedules.set(token, { callback, delay })
      return token
    },
    clearTimeout(token) { schedules.delete(token) },
  })

  return {
    host, schedules,
    remove() {
      host.isConnected = false
      observe()
      assert.equal(disconnected, true)
    },
  }
}

function waitFor(condition) {
  return new Promise((resolve, reject) => {
    let attempts = 0
    function check() {
      if (condition()) resolve()
      else if (++attempts === 200) reject(new Error('Widget did not reach the expected state'))
      else setTimeout(check, 5)
    }
    check()
  })
}

const response = (value, status = 200) => new Response(JSON.stringify(value), { status })
const data = {
  name: markup, presence_count: 432, instant_invite: invite,
  channels: [{ id: 'one', name: markup }],
  members: [
    { username: markup, avatar_url: 'javascript:void(0)', channel_id: 'one' },
    { username: 'External avatar', avatar_url: 'https://example.invalid/avatar.png' },
    { username: 'Discord avatar', avatar_url: 'https://cdn.discordapp.com/avatar.png' },
  ],
}
const icon = '0123456789abcdef0123456789abcdef'
const banner = 'abcdef0123456789abcdef0123456789'

test('persisted settings only accept bounded own values and recover legacy settings', () => {
  const stored = JSON.parse('{"__proto__":{"showName":false},"constructor":{"prototype":{"polluted":true}}}')
  Object.assign(stored, { background: '#000; color:red', fontFamily: 'serif; color:red',
    width: 1e10, height: NaN, joinText: 'a'.repeat(1000), inviteUrl: 'https://discord.gg@example.invalid/test' })
  const config = readConfig(stored)
  assert.equal(config.showName, true)
  assert.equal(config.background, defaultConfig.background)
  assert.equal(config.fontFamily, defaultConfig.fontFamily)
  assert.equal(config.width, 1200)
  assert.equal(config.height, defaultConfig.height)
  assert.equal(config.joinText.length, 256)
  assert.equal(config.inviteUrl, '')
  assert.equal(Object.hasOwn(config, '__proto__'), false)
  assert.equal(Object.prototype.polluted, undefined)
  assert.equal(readConfig(Object.create({ background: '#ffffff' })).background, defaultConfig.background)

  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: key => key === 'legacy' ? '{"width":480}' : '[]' },
    })
    assert.equal(readSavedConfig('current', 'legacy').width, 480)
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage)
    else delete globalThis.localStorage
  }
})

test('export refuses a malformed guild ID before creating script text', () => {
  assert.equal(generateEmbed(markup, defaultConfig), '')
})

for (const [name, template] of [['Compact', undefined], ['Readable', readable]]) {
  test(name + ' treats Discord and configuration text as inert and validates URLs', async () => {
    const calls = []
    const config = {
      ...defaultConfig, joinText: markup,
      logo: 'https://user:password@example.invalid/logo.png',
      banner: 'data:image/svg+xml,' + markup,
      inviteUrl: 'https://discord.com/invite/example',
      background: '#000; color:red', fontFamily: 'serif; color:red',
    }
    const widget = startEmbed(generateEmbed(id, config, template), async (url, options) => {
      calls.push(url)
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error')
      return url.includes('/invites/') ? response({ guild: { id, icon, banner } }) : response(data)
    })
    const root = widget.host.shadowRoot
    await waitFor(() => root.querySelector('.join'))
    assert.equal(calls.length, 2, 'same invite code should be looked up once')
    assert.equal(root.querySelector('.name').textContent, markup)
    assert.equal(root.querySelector('.member-name').textContent, markup)
    assert.ok(root.find(node => node.tag === 'li' && node.textContent === markup))
    assert.equal(root.querySelector('.join').textContent, markup.trim())
    assert.equal(root.querySelector('.join').href, config.inviteUrl)
    assert.equal(root.querySelector('.join').rel, 'noopener noreferrer')
    assert.equal(root.querySelector('.avatar').src, 'https://cdn.discordapp.com/avatar.png')
    assert.ok(root.querySelector('.logo').src.includes('/' + icon + '.webp'))
    assert.ok(root.querySelector('.banner').src.includes('/' + banner + '.webp'))
    assert.equal(root.querySelector('.widget').style.get('--background'), defaultConfig.background)
    assert.equal(root.find(node => node.tag === 'style').nonce, 'fixture-nonce')
    assert.equal(widget.schedules.size, 1)
    widget.remove()
    assert.equal(widget.schedules.size, 0)
  })

  test(name + ' rejects non-HTTPS, non-Discord invite and oversized URLs', async () => {
    const widget = startEmbed(generateEmbed(id, {
      ...defaultConfig,
      logo: 'http://example.invalid/icon.png',
      banner: 'https://example.invalid/' + 'a'.repeat(3000),
      inviteUrl: 'https://discord.gg.example.invalid/other',
    }, template), async (url) => {
      assert.ok(url.endsWith('/widget.json'))
      return response({ ...data, instant_invite: 'javascript:void(0)' })
    })
    const root = widget.host.shadowRoot
    await waitFor(() => root.querySelector('.name'))
    for (const selector of ['.join', '.logo', '.banner']) {
      assert.equal(root.querySelector(selector), undefined)
    }
    widget.remove()
  })

  test(name + ' honors rate limits and aborts a detached widget request', async () => {
    const rateLimited = startEmbed(generateEmbed(id, defaultConfig, template),
      async () => response({ retry_after: 600 }, 429))
    await waitFor(() => rateLimited.schedules.size)
    assert.ok(Array.from(rateLimited.schedules.values())[0].delay >= 599000)
    rateLimited.remove()

    let signal
    const pending = startEmbed(generateEmbed(id, defaultConfig, template), (_url, options) => {
      signal = options.signal
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    })
    pending.remove()
    assert.equal(signal.aborted, true)
    assert.equal(pending.schedules.size, 0)
  })
}

test('oversized Discord bodies and collections are bounded', async () => {
  const original = globalThis.fetch
  try {
    globalThis.fetch = async () => response({ ...data, filler: 'a'.repeat(1048576) })
    await assert.rejects(fetchWidget(id), /invalid widget response/)
    globalThis.fetch = async () => response({
      name: 'x'.repeat(1000), presence_count: 0,
      members: Array.from({ length: 300 }, () => ({ username: 'member' })),
    })
    const widget = await fetchWidget(id)
    assert.equal(widget.name.length, 256)
    assert.equal(widget.members.length, 256)
    assert.equal(widget.online, 0)
  } finally {
    globalThis.fetch = original
  }
})
