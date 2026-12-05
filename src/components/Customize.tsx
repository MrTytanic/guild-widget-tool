import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { colors, fonts, hexColor, sizes, visibility } from '../widget/config'
import type { WidgetConfig } from '../widget/config'

type Props = {
  config: WidgetConfig
  onChange: (change: Partial<WidgetConfig>) => void
  resetKey: number
  onReset: () => void
}

function ColorField({ label, value, change }: { label: string, value: string, change: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const displayed = draft ?? value

  return <div className="color-field">
    <span>{label}</span>
    <div className="color-control">
      <input type="color" aria-label={label + ' color picker'} value={value} onChange={(event) => change(event.target.value.toUpperCase())} />
      <input aria-label={label + ' HEX'} value={displayed} maxLength={7} spellCheck={false}
        aria-invalid={!hexColor.test(displayed)} onBlur={() => setDraft(null)}
        onChange={(event) => {
          const next = event.target.value
          if (hexColor.test(next)) {
            setDraft(null)
            change(next.toUpperCase())
          } else setDraft(next)
        }} />
    </div>
  </div>
}

function SizeField({ label, value, min, max, change }: {
  label: string, value: number, min: number, max: number, change: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const displayed = draft ?? String(value)

  const inputId = useId()

  function adjust(delta: number) {
    const candidate = displayed === '' ? value : Math.round(Number(displayed))
    const next = Number.isFinite(candidate) ? candidate : value
    setDraft(null)
    change(Math.max(min, Math.min(max, next + delta)))
  }

  return <div className="field">
    <label htmlFor={inputId}>{label}</label>
    <div className="unit-field">
      <input id={inputId} type="number" value={displayed} min={min} max={max} step={1}
        onChange={(event) => {
          const next = event.target.valueAsNumber
          if (Number.isInteger(next) && next >= min && next <= max) {
            setDraft(null)
            change(next)
          } else setDraft(event.target.value)
        }}
        onBlur={() => adjust(0)} />
      <span className="unit" aria-hidden="true">px</span>
      <div className="steppers">
        <button type="button" tabIndex={-1} aria-label={'Increase ' + label.toLowerCase()}
          onMouseDown={(event) => event.preventDefault()} onClick={() => adjust(1)}><ChevronUp size={12} /></button>
        <button type="button" tabIndex={-1} aria-label={'Decrease ' + label.toLowerCase()}
          onMouseDown={(event) => event.preventDefault()} onClick={() => adjust(-1)}><ChevronDown size={12} /></button>
      </div>
    </div>
  </div>
}

export function Customize({ config, onChange, onReset, resetKey }: Props) {
  function update<Key extends keyof WidgetConfig>(key: Key, value: WidgetConfig[Key]) {
    onChange({ [key]: value })
  }

  function sizeField(key: keyof typeof sizes) {
    const [label, min, max] = sizes[key]
    return <SizeField key={key + resetKey} label={label} min={min} max={max} value={config[key]} change={(value) => update(key, value)} />
  }

  return <section className="panel settings" aria-labelledby="customize-title">
    <div className="panel-heading">
      <h2 id="customize-title">Customization</h2>
      <button type="button" className="quiet" onClick={onReset}><RotateCcw size={14} /> Reset</button>
    </div>

    <fieldset>
      <legend>Colors</legend>
      <div className="fields">
        {(Object.keys(colors) as (keyof typeof colors)[]).map((key) =>
          <ColorField key={key + resetKey} label={colors[key]} value={config[key]} change={(value) => update(key, value)} />)}
      </div>
    </fieldset>

    <fieldset>
      <legend>Dimensions</legend>
      <div className="fields">{(['width', 'height', 'padding', 'radius'] as const).map(sizeField)}</div>
    </fieldset>

    <fieldset>
      <legend>Typography</legend>
      <div className="fields">
        <label className="field">Font family
          <span className="select-field"><select value={config.fontFamily} onChange={(event) => {
            const family = fonts.find((font) => font === event.target.value)
            if (family) update('fontFamily', family)
          }}>
            {fonts.map((font) => <option key={font}>{font}</option>)}
          </select><ChevronDown size={14} aria-hidden="true" /></span>
        </label>
        {sizeField('fontSize')}
      </div>
    </fieldset>

    <fieldset>
      <legend>Branding</legend>
      <div className="fields branding">
        <label className="field">Logo URL
          <input type="url" maxLength={2048} placeholder="Automatic" value={config.logo} onChange={(event) => update('logo', event.target.value)} />
        </label>
        <label className="field">Banner URL
          <input type="url" maxLength={2048} placeholder="Automatic" value={config.banner} onChange={(event) => update('banner', event.target.value)} />
        </label>
        <label className="field">Invite URL override
          <input type="url" maxLength={2048} placeholder="Automatic" value={config.inviteUrl} onChange={(event) => update('inviteUrl', event.target.value)} />
        </label>
        <label className="field">Join button text
          <input maxLength={256} value={config.joinText} onChange={(event) => update('joinText', event.target.value)} />
        </label>
      </div>
    </fieldset>

    <fieldset>
      <legend>Visibility</legend>
      <div className="fields toggles">
        {(Object.keys(visibility) as (keyof typeof visibility)[]).map((key) =>
          <label key={key} className="toggle">
            <input type="checkbox" checked={config[key]} onChange={(event) => update(key, event.target.checked)} />
            <span>{visibility[key]}</span>
          </label>)}
      </div>
    </fieldset>
  </section>
}
