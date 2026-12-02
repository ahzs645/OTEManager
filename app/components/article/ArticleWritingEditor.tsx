import { useEffect, useRef, useState } from 'react'
import type { createWritingEditor } from './writing-editor-engine'
import '@milkdown/crepe/theme/common/prosemirror.css'
import '@milkdown/crepe/theme/common/reset.css'
import '@milkdown/crepe/theme/common/top-bar.css'
import '@milkdown/crepe/theme/common/link-tooltip.css'
import '@milkdown/crepe/theme/common/list-item.css'
import '@milkdown/crepe/theme/common/table.css'
import '@milkdown/crepe/theme/common/placeholder.css'
import '@milkdown/crepe/theme/frame.css'
import './article-writing-editor.css'

export function ArticleWritingEditor({ value, onChange }: {
  value: string
  onChange: (value: string) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const latest = useRef({ value, onChange })
  const loadedValue = useRef(value)
  const synchronize = useRef<((markdown: string) => void) | null>(null)
  const [source, setSource] = useState(false)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')

  useEffect(() => {
    latest.current = { value, onChange }
    if (value !== loadedValue.current) synchronize.current?.(value)
  }, [value, onChange])

  useEffect(() => {
    let active = true
    let instance: Awaited<ReturnType<typeof createWritingEditor>> | undefined
    const mount = root.current
    const start = async () => {
      try {
        const { createWritingEditor } = await import('./writing-editor-engine')
        if (!active || !mount) return
        const initial = latest.current.value
        instance = await createWritingEditor(mount, initial, (markdown) => {
          if (!active || !synchronize.current) return
          loadedValue.current = markdown
          latest.current.onChange(markdown)
        })
        if (!active) return
        loadedValue.current = initial
        synchronize.current = (markdown) => {
          instance?.replace(markdown)
          loadedValue.current = markdown
        }
        if (latest.current.value !== initial) synchronize.current(latest.current.value)
        setState('ready')
      } catch {
        if (active) setState('failed')
      }
    }
    const startup = start()
    return () => {
      active = false
      synchronize.current = null
      void startup.then(() => instance?.destroy()).catch(() => {})
    }
  }, [])

  const showMarkdown = source || state !== 'ready'
  return (
    <div className="article-writing">
      <div className="article-writing-mode">
        <button type="button" className="btn btn-ghost btn-sm" disabled={state !== 'ready'}
          aria-pressed={!showMarkdown} onClick={() => setSource(false)}>Visual</button>
        <button type="button" className="btn btn-ghost btn-sm"
          aria-pressed={showMarkdown} onClick={() => setSource(true)}>Markdown</button>
        {state === 'starting' && <span className="text-xs" role="status">Loading visual editor…</span>}
        {state === 'failed' && <span className="text-xs" role="status">Visual editor unavailable.</span>}
      </div>
      <div ref={root} hidden={showMarkdown} />
      {showMarkdown && (
        <textarea aria-label="Article Markdown" value={value} onChange={(event) => onChange(event.target.value)}
          placeholder="Paste or type article content in Markdown…"
          className="w-full min-h-[400px] p-3 text-sm font-mono resize-y" />
      )}
    </div>
  )
}
