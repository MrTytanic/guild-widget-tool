import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Moon, Sun } from 'lucide-react'
import { Customize } from './components/Customize'
import { Preview } from './components/Preview'
import { CodePanel } from './components/CodePanel'
import { fetchWidget, parseGuildId, WidgetError } from './widget/api'
import type { WidgetData } from './widget/runtime.js'
import { defaultConfig, readSavedConfig, readStorage, writeStorage } from './widget/config'

const configKey = 'guild-widget-tool.config'
const themeKey = 'guild-widget-tool.theme'
const legacyConfigKey = 'discord-widget-builder.config'
const legacyThemeKey = 'discord-widget-builder.theme'
const repository = 'https://github.com/MrTytanic/guild-widget-tool'

function initialTheme() {
  const stored = readStorage(themeKey)
  if (stored === 'dark' || stored === 'light') return stored
  const legacy = readStorage(legacyThemeKey)
  if (legacy === 'dark' || legacy === 'light') return legacy
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [config, setConfig] = useState(() => readSavedConfig(configKey, legacyConfigKey))
  const [theme, setTheme] = useState(initialTheme)
  const [input, setInput] = useState('')
  const [loaded, setLoaded] = useState<{ id: string, data: WidgetData } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  const active = useRef<AbortController | null>(null)

  useEffect(() => writeStorage(configKey, config), [config])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => writeStorage(themeKey, theme), [theme])
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!retryAt) return
    function release() {
      const remaining = retryAt - Date.now()
      if (remaining <= 0) {
        setRetryAt(0)
        return
      }
      timer = window.setTimeout(release, Math.min(remaining, 2_147_483_647))
    }
    let timer: number
    release()
    return () => clearTimeout(timer)
  }, [retryAt])

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (active.current || retryAt) return
    const id = parseGuildId(input)
    if (!id) {
      setInvalid(true)
      setError('Enter a valid guild ID or Discord widget API URL.')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setError('')
    setLoading(true)
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      const data = await fetchWidget(id, controller.signal)
      setLoaded({ id, data })
    } catch (cause) {
      if (cause instanceof WidgetError && cause.retryAfter) setRetryAt(Date.now() + cause.retryAfter)
      setError(cause instanceof WidgetError ? cause.message : 'The Discord request timed out. Try again.')
    } finally {
      clearTimeout(timeout)
      active.current = null
      setLoading(false)
    }
  }

  function reset() {
    setConfig({ ...defaultConfig })
    setResetKey((key) => key + 1)
  }

  return <>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="./"><img src={import.meta.env.BASE_URL + 'favicon.svg'} width={26} height={26} alt="" /> Guild Widget Tool</a>
        <nav aria-label="Site">
          <button type="button" className="icon-button" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => {
              document.documentElement.dataset.themeTransition = ''
              setTheme((current) => current === 'dark' ? 'light' : 'dark')
            }}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <a className="github" href={repository} target="_blank" rel="noopener noreferrer">
            GitHub <ArrowUpRight size={13} />
          </a>
        </nav>
      </div>
    </header>

    <main>
      <h1 className="sr-only">Guild Widget Tool</h1>
      <section className="connection" aria-label="Server connection">
        <form onSubmit={(event) => void load(event)} noValidate aria-busy={loading}>
          <label className="field" htmlFor="guild">Guild ID or widget API URL</label>
          <div className="connect-row">
            <input id="guild" value={input}  spellCheck={false} maxLength={2048}
              autoComplete="off" aria-invalid={invalid} aria-describedby={error ? 'server-error' : undefined}
              onChange={(event) => {
                setInput(event.target.value)
                if (invalid) { setInvalid(false); setError('') }
              }} />
            <button type="submit" className="primary" disabled={loading || Boolean(retryAt)}>
              {loading ? 'Loading…' : retryAt ? 'Rate limited' : 'Load server'}
            </button>
          </div>
        </form>
        {error && <p className="server-error" id="server-error" role="alert">{error}{loaded && ' The editor still shows ' + loaded.data.name + '.'}</p>}
        <details>
          <summary>Enable a server widget</summary>
          <p>In Discord, open <strong>Server Settings → Widget</strong> and turn on <strong>Enable Server Widget</strong>. Select an invite channel to make a join link available. Copy the server ID from the Widget settings.</p>
        </details>
      </section>

      <div className="workspace">
        <Customize resetKey={resetKey} config={config}
          onChange={(change) => setConfig((current) => ({ ...current, ...change }))} onReset={reset} />
        <div className="results">
          <Preview config={config} data={loaded?.data ?? null} guildId={loaded?.id} loading={loading} />
          <CodePanel id={loaded?.id} config={config} />
        </div>
      </div>
    </main>
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-links">
          <span>© 2026 Tytanic</span>
          <a href="https://tytanic.dev">Website</a>
          <a href="https://github.com/MrTytanic">GitHub</a>
          <a href={repository}>Source</a>
          <a href={repository + '/blob/main/LICENSE'}>MIT License</a>
        </div>
        <p>Unofficial project; not affiliated with Discord.</p>
      </div>
    </footer>
  </>
}
