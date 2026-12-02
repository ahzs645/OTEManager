import { useEffect, useRef, useState } from 'react'
import type { createWritingEditor } from './writing-editor-engine'
import { MarkdownPreview } from './MarkdownPreview'
import '@milkdown/crepe/theme/common/prosemirror.css'
import '@milkdown/crepe/theme/common/reset.css'
import '@milkdown/crepe/theme/common/top-bar.css'
import '@milkdown/crepe/theme/common/link-tooltip.css'
import '@milkdown/crepe/theme/common/list-item.css'
import '@milkdown/crepe/theme/common/table.css'
import '@milkdown/crepe/theme/common/placeholder.css'
import '@milkdown/crepe/theme/frame.css'
import './article-writing-editor.css'

export function ArticleWritingEditor({ value, onChange, readOnly = false }: {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const latest = useRef({ value, onChange, readOnly })
  const loadedValue = useRef(value)
  const synchronize = useRef<((markdown: string) => void) | null>(null)
  const setReadOnly = useRef<((value: boolean) => void) | null>(null)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    latest.current = { value, onChange, readOnly }
    if (value !== loadedValue.current) synchronize.current?.(value)
    setReadOnly.current?.(readOnly)
  }, [value, onChange, readOnly])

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
        setReadOnly.current = instance.setReadOnly
        instance.setReadOnly(latest.current.readOnly)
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
      setReadOnly.current = null
      void startup.then(() => instance?.destroy()).catch(() => {})
    }
  }, [attempt])

  return (
    <div className="article-writing" data-preview={readOnly}>
      <div ref={root} hidden={state !== 'ready'} />
      {state !== 'ready' && (
        <div className="article-writing-fallback">
          {state === 'starting' ? <p className="text-xs" role="status">Loading visual editor…</p> : (
            <div className="flex items-center gap-2">
              <p className="text-sm" role="alert">The visual editor couldn’t load.</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                setState('starting')
                setAttempt((previous) => previous + 1)
              }}>Retry</button>
            </div>
          )}
          <MarkdownPreview content={value} />
        </div>
      )}
    </div>
  )
}
