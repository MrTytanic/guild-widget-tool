import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Clipboard } from 'lucide-react'
import { generateEmbed } from '../widget/export'
import type { EmbedFormat, EmbedTemplate } from '../widget/export'
import type { WidgetConfig } from '../widget/config'

const tokens = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|<\/?[\w-]+|\b(?:const|let|if|return|class|new|function|async|await|try|catch|true|false|null|for|throw)\b|\b\d+(?:\.\d+)?\b)/g

function highlight(code: string) {
  return code.split(tokens).map((part, index) => index % 2
    ? <span key={index} className={part.startsWith('//') ? 'comment' : /^["'`]/.test(part) ? 'string' : 'token'}>{part}</span>
    : part)
}

export function CodePanel({ id, config }: { id?: string, config: WidgetConfig }) {
  const [format, setFormat] = useState<EmbedFormat>('compact')
  const [readable, setReadable] = useState<EmbedTemplate>()
  const [formatError, setFormatError] = useState('')
  const loading = format === 'readable' && !readable && !formatError
  const code = useMemo(() => {
    const template = format === 'readable' ? readable : undefined
    return id && (format === 'compact' || template) ? generateEmbed(id, config, template) : ''
  }, [id, config, format, readable])

  async function changeFormat(next: EmbedFormat) {
    setFormat(next)
    setFormatError('')
    if (next === 'compact' || readable) return
    try {
      setReadable(await import('../widget/readable-embed'))
    } catch {
      setFormatError('Could not load Readable format. Switch to Compact or try again.')
    }
  }

  const [result, setResult] = useState<{ code: string, message: string }>()
  const message = result?.code === code ? result.message : ''
  const copied = message === 'Copied to clipboard.'

  const resetTimer = useRef<number | undefined>(undefined)
  const copyAttempt = useRef(0)

  useEffect(() => () => {
    copyAttempt.current++
    window.clearTimeout(resetTimer.current)
  }, [])

  async function copy() {
    const attempt = ++copyAttempt.current
    window.clearTimeout(resetTimer.current)
    try {
      await navigator.clipboard.writeText(code)
      if (attempt !== copyAttempt.current) return
      setResult({ code, message: 'Copied to clipboard.' })
      resetTimer.current = window.setTimeout(() => setResult(undefined), 2000)
    } catch {
      if (attempt !== copyAttempt.current) return
      setResult({ code, message: 'Clipboard access failed. Select and copy the code manually.' })
    }
  }

  return <section className="panel output" aria-labelledby="code-title">
    <div className="panel-heading">
      <h2 id="code-title">Embed code</h2>
      <div className="code-actions">
        <span className="select-field">
          <select aria-label="Export format" value={format}
            onChange={(event) => void changeFormat(event.target.value === 'readable' ? 'readable' : 'compact')}>
            <option value="compact">Compact</option>
            <option value="readable">Readable</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </span>
        <button type="button" className="quiet copy-button" data-copied={copied} disabled={!code} onClick={() => void copy()}>
          <span key={String(copied)}>{copied ? <Check size={14} /> : <Clipboard size={14} />}</span> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
    {code ? <pre tabIndex={0} aria-label="Generated embed code"><code>{highlight(code)}</code></pre>
      : <p className="code-empty" role="status">
        {format === 'readable' && formatError ? formatError : loading ? 'Loading Readable format…' : 'Load a server to generate its embed code.'}
      </p>}
    <div className={copied || !message ? 'sr-only' : 'copy-status'} role="status">{message}</div>
  </section>
}
