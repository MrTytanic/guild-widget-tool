import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { applyInviteOverride, renderWidget, resolveInvite, parseInvite } from '../widget/runtime.js'
import type { WidgetData } from '../widget/runtime.js'
import type { WidgetConfig } from '../widget/config'
import css from '../widget/widget.css?inline'
import previewCss from './preview.css?inline'

const sample: WidgetData = {
  name: 'The Common Room',
  online: 128,
  invite: '',
  icon: '',
  banner: '',
  channels: [{ id: 'lounge', name: 'The Lounge' }, { id: 'studio', name: 'Studio' }],
  members: [
    { name: 'Aria', status: 'online', avatar: '', activity: 'Listening to music', channelId: 'lounge' },
    { name: 'Jules', status: 'idle', avatar: '', activity: '', channelId: '' },
    { name: 'Kai', status: 'dnd', avatar: '', activity: '', channelId: '' },
  ],
}

// Give the pending widget the same sections and visibility rules as the loaded preview.
const skeleton: WidgetData = {
  name: 'Server name',
  online: 0,
  invite: '',
  icon: '',
  banner: '',
  channels: [{ id: 'voice', name: 'Voice channel' }],
  members: [
    { name: 'Member name', status: 'online', avatar: '', activity: 'Activity', channelId: '' },
    { name: 'Member name', status: 'online', avatar: '', activity: '', channelId: '' },
  ],
}

type Props = { config: WidgetConfig, data: WidgetData | null, guildId?: string, loading: boolean }

export function Preview({ config, data, guildId, loading }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const previousData = useRef<WidgetData | null>(null)
  const inviteUrl = config.inviteUrl.trim()
  const [manual, setManual] = useState<{ guildId: string, url: string, invite: string, icon: string, banner: string }>()
  const activeOverride = manual?.guildId === guildId && manual?.url === inviteUrl ? manual : undefined

  const automaticInvite = data?.invite
  useEffect(() => {
    const manualInvite = parseInvite(inviteUrl)
    if (!guildId || !manualInvite || manualInvite.code === parseInvite(automaticInvite)?.code) return
    const controller = new AbortController()
    // Wait for typing to settle before requesting invite metadata.
    const timer = window.setTimeout(async () => {
      const resolved = await resolveInvite(inviteUrl, guildId, controller.signal)
      if (!controller.signal.aborted) setManual({ guildId, url: inviteUrl, ...resolved })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [guildId, inviteUrl, automaticInvite])


  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    const root = node.shadowRoot ?? node.attachShadow({ mode: 'open' })
    const manualInvite = parseInvite(inviteUrl)
    const sharedInvite = manualInvite && manualInvite.code === parseInvite(data?.invite)?.code
    const widgetData = data && sharedInvite
      ? { ...data, invite: manualInvite.href }
      : data && activeOverride ? applyInviteOverride(data, activeOverride) : data
    renderWidget(root, css + previewCss, config,
      loading ? { ...skeleton, invite: widgetData?.invite ?? '' } : (widgetData ?? sample))
    if (!loading && data && previousData.current !== data) {
      root.querySelector('.widget')?.classList.add('revealed')
    }
    previousData.current = data
  }, [config, data, loading, activeOverride, inviteUrl])

  return <section className="panel preview" aria-labelledby="preview-title">
    <div className="panel-heading">
      <h2 id="preview-title">Live preview</h2>
    </div>
    <p className="sr-only" role="status">{loading ? 'Loading Discord data…' : ''}</p>
    <div className="stage" aria-busy={loading}>
      <div ref={host} className="widget-host" data-loading={loading} data-avatars={config.showAvatars} inert={loading} />
    </div>
  </section>
}
