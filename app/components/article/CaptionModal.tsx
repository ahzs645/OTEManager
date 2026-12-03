import { Combobox } from '~/components/Combobox'
import { useEffect, useId, useRef, useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { LoadingSpinner } from '~/components/Layout'
import { CAPTION_CONTEXT_LIMIT, type CaptionSetup } from '../../../shared/article-caption'
import { captionEndpoint, readCaptionPreferences, standardCaptionPrompts } from '~/lib/caption-preferences'

interface CaptionModalProps {
  photo: {
    id: string
    name: string
    caption: string
    photoUrl: string
  }
  captionText: string
  onCaptionChange: (text: string) => void
  onSave: () => void
  onClose: () => void
  isSaving: boolean
  articleId: string
  getArticleText?: () => string
  saveError?: string
}

export function CaptionModal({
  photo,
  captionText,
  onCaptionChange,
  onSave,
  onClose,
  isSaving,
  articleId,
  getArticleText,
  saveError,
}: CaptionModalProps) {
  const headingId = useId()
  const captionId = useId()
  const [preferences] = useState(readCaptionPreferences)
  const [setup, setSetup] = useState<CaptionSetup>()
  const [promptName, setPromptName] = useState(preferences.promptName)
  const prompts = [...standardCaptionPrompts, ...preferences.prompts]
  const selectedPrompt = prompts.find((prompt) => prompt.name === promptName) ?? prompts[0]
  const [suggestion, setSuggestion] = useState('')
  const [error, setError] = useState('')
  const [generating, setGenerating] = useState(false)
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch(captionEndpoint, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load OpenRouter settings.')
        setSetup(await response.json())
      })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load OpenRouter settings.') })
    return () => { controller.abort(); requestRef.current?.abort() }
  }, [])

  const generate = async () => {
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller
    setGenerating(true)
    setError('')
    setSuggestion('')
    try {
      const response = await fetch(captionEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articleId,
          photoId: photo.id,
          prompt: selectedPrompt.text,
          model: preferences.model || undefined,
          draftContent: getArticleText?.().slice(0, CAPTION_CONTEXT_LIMIT),
        }),
        signal: controller.signal,
      })
      const result = await response.json()
      if (!response.ok || typeof result.caption !== 'string') {
        throw new Error(result.error || 'Could not generate a caption.')
      }
      setSuggestion(result.caption)
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not generate a caption.')
    } finally {
      requestRef.current = null
      if (!controller.signal.aborted) setGenerating(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      {/* Backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(4px)',
        }}
        onClick={onClose}
      />

      {/* Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}
        style={{
          position: 'relative',
          background: 'var(--bg-surface)',
          borderRadius: '12px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          width: '100%',
          maxWidth: '650px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.25rem',
            flexShrink: 0,
            borderBottom: '1px solid var(--border-default)',
          }}
        >
          <h3 id={headingId} style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--fg-default)', margin: 0 }}>
            Edit Caption
          </h3>
          <button
            aria-label="Close caption editor"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '0.25rem',
              color: 'var(--fg-muted)',
            }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.25rem', minHeight: 0, overflowY: 'auto' }}>
          {/* Photo Preview */}
          <div
            style={{
              marginBottom: '1rem',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <img
              src={photo.photoUrl}
              alt={photo.name}
              style={{
                maxWidth: '100%',
                maxHeight: 'min(28vh, 300px)',
                width: 'auto',
                height: 'auto',
                borderRadius: '8px',
                objectFit: 'contain',
              }}
            />
          </div>

          {/* Photo Name */}
          <p
            style={{
              fontSize: '0.875rem',
              fontWeight: 500,
              color: 'var(--fg-default)',
              marginBottom: '0.75rem',
            }}
          >
            {photo.name}
          </p>

          {/* Caption Input */}
          <label
            htmlFor={captionId}
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 500,
              color: 'var(--fg-muted)',
              marginBottom: '0.5rem',
            }}
          >
            Caption
          </label>
          <textarea
            id={captionId}
            value={captionText}
            onChange={(e) => onCaptionChange(e.target.value)}
            placeholder="Enter a descriptive caption for this photo..."
            rows={4}
            style={{
              width: '100%',
              padding: '0.75rem',
              fontSize: '0.875rem',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: '8px',
              color: 'var(--fg-default)',
              resize: 'vertical',
              minHeight: '100px',
            }}
            autoFocus
          />
          <details className="mt-4 rounded-lg p-3" style={{ background: 'var(--bg-subtle)' }}>
            <summary className="cursor-pointer text-sm font-semibold">Draft with OpenRouter</summary>
            <p className="mt-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
              {setup?.available
                ? `Generate sends this photo and article text to OpenRouter using ${preferences.model || setup.model}.`
                : 'Add an API key in Settings to enable generation.'}{' '}
              <a href="/settings#openrouter-captions" className="underline">OpenRouter settings</a>
            </p>
            <label className="mt-3 block text-xs font-medium">
              Caption prompt
              <Combobox
                className="mt-1 w-full"
                value={selectedPrompt.name}
                onChange={setPromptName}
                options={prompts.map((prompt) => ({ value: prompt.name, label: prompt.name }))}
              />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary btn-sm" disabled={!setup?.available || generating || isSaving} onClick={generate}>
                {generating ? <LoadingSpinner size="sm" /> : <Sparkles className="w-4 h-4" />}
                {generating ? 'Generating…' : 'Generate draft'}
              </button>
            </div>
            {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
            {suggestion && (
              <div className="mt-3 rounded border p-3" style={{ borderColor: 'var(--border-default)' }}>
                <p className="text-sm whitespace-pre-wrap" role="status">{suggestion}</p>
                <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => {
                  onCaptionChange(suggestion)
                  setSuggestion('')
                }}>Use draft</button>
              </div>
            )}
          </details>
          {saveError && <p className="mt-2 text-sm" role="alert">{saveError}</p>}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
            padding: '1rem 1.25rem',
            flexShrink: 0,
            borderTop: '1px solid var(--border-default)',
            background: 'var(--bg-subtle)',
          }}
        >
          <button
            onClick={onClose}
            className="btn btn-secondary"
          >
            Cancel
          </button>
          <button
            onClick={onSave}
            disabled={isSaving}
            className="btn btn-primary"
          >
            {isSaving ? <LoadingSpinner size="sm" /> : 'Save Caption'}
          </button>
        </div>
      </div>
    </div>
  )
}
