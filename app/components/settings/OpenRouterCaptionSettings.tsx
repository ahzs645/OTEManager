import { Combobox } from '~/components/Combobox'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Section } from '~/components/Layout'
import { captionEndpoint, readCaptionPreferences, saveCaptionPreferences, standardCaptionPrompts } from '~/lib/caption-preferences'
import { CAPTION_PROMPT_LIMIT, type CaptionModel, type CaptionSetup } from '../../../shared/article-caption'

export function OpenRouterCaptionSettings() {
  const [setup, setSetup] = useState<CaptionSetup>()
  const [preferences, setPreferences] = useState(readCaptionPreferences)
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<CaptionModel[]>([])
  const [modelsBusy, setModelsBusy] = useState(false)
  const [keyBusy, setKeyBusy] = useState(false)
  const [promptName, setPromptName] = useState('')
  const [promptText, setPromptText] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadModels = useCallback(async (signal?: AbortSignal) => {
    setModelsBusy(true)
    try {
      const response = await fetch(`${captionEndpoint}?models`, { signal })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setModels(data.models)
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : 'Could not load models.')
    } finally {
      if (!signal?.aborted) setModelsBusy(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch(captionEndpoint, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load OpenRouter settings.')
        setSetup(await response.json())
      })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load OpenRouter settings.') })
    void loadModels(controller.signal)
    return () => controller.abort()
  }, [loadModels])

  async function changeKey(method: 'PUT' | 'DELETE') {
    setKeyBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch(captionEndpoint, {
        method,
        ...(method === 'PUT' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey }) } : {}),
      })
      if (!response.ok) throw new Error((await response.json()).error)
      setApiKey('')
      const status = await fetch(captionEndpoint)
      if (status.ok) setSetup(await status.json())
      setMessage(method === 'PUT' ? 'OpenRouter key verified and saved for this browser.' : 'OpenRouter key removed from this browser.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the OpenRouter key.')
    } finally {
      setKeyBusy(false)
    }
  }

  function saveOptions(next: typeof preferences, notice: string) {
    setError('')
    try {
      saveCaptionPreferences(next)
      setPreferences(next)
      setMessage(notice)
    } catch {
      setError('This browser could not save your caption preferences.')
    }
  }

  function savePrompt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = promptName.trim(), text = promptText.trim()
    if (!name || !text) return
    if (standardCaptionPrompts.some((prompt) => prompt.name.toLowerCase() === name.toLowerCase())) {
      setError('Choose a distinct name for your custom prompt.')
      return
    }
    const prompts = [...preferences.prompts.filter((prompt) => prompt.name !== name), { name, text }]
    saveOptions({ ...preferences, prompts, promptName: name }, 'Caption prompt saved.')
  }

  return (
    <Section title="OpenRouter captions">
      <div className="grid gap-4">
        <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void changeKey('PUT') }}>
          <label className="grid gap-1 text-sm">
            OpenRouter API key
            <input className="input" type="password" autoComplete="off" value={apiKey}
              onChange={(event) => setApiKey(event.target.value)} placeholder={setup?.personalKey ? 'Enter a replacement key' : 'Paste an OpenRouter key'} required />
          </label>
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {setup?.personalKey ? 'A verified key is saved for this browser.' : setup?.available ? 'The server’s default key is available.' : 'Add a key to enable caption drafts in this browser.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={keyBusy || !apiKey.trim()}>Verify and save key</Button>
            {setup?.personalKey && <Button type="button" variant="secondary" size="sm" disabled={keyBusy} onClick={() => void changeKey('DELETE')}>Remove browser key</Button>}
          </div>
        </form>
        <div className="grid gap-2">
          <label className="grid gap-1 text-sm">
            Caption model
            <Combobox
              className="w-full"
              value={preferences.model}
              onChange={(model) => saveOptions({ ...preferences, model }, 'Caption model saved.')}
              options={[
                { value: '', label: setup?.model ? `Server default (${setup.model})` : 'Server default' },
                ...(preferences.model && !models.some((model) => model.id === preferences.model)
                  ? [{ value: preferences.model, label: preferences.model }]
                  : []),
                ...models.map((model) => ({ value: model.id, label: `${model.name} (${model.id})` })),
              ]}
            />
          </label>
          <div><Button type="button" size="sm" variant="secondary" disabled={modelsBusy} onClick={() => { setError(''); void loadModels() }}>{modelsBusy ? 'Loading models…' : 'Refresh model list'}</Button></div>
        </div>
        <form className="grid gap-2" onSubmit={savePrompt}>
          <label className="grid gap-1 text-sm">
            Default caption prompt
            <Combobox
              className="w-full"
              value={preferences.promptName}
              onChange={(name) => {
                const prompt = preferences.prompts.find((item) => item.name === name)
                setPromptName(prompt?.name ?? '')
                setPromptText(prompt?.text ?? '')
                saveOptions({ ...preferences, promptName: name }, 'Default caption prompt saved.')
              }}
              options={[...standardCaptionPrompts, ...preferences.prompts].map((prompt) => ({
                value: prompt.name,
                label: prompt.name,
              }))}
            />
          </label>
          <label className="grid gap-1 text-sm">Custom prompt name<input className="input" value={promptName} maxLength={80} onChange={(event) => setPromptName(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Custom prompt<textarea className="input" rows={3} value={promptText} maxLength={CAPTION_PROMPT_LIMIT} onChange={(event) => setPromptText(event.target.value)} /></label>
          <div><Button type="submit" size="sm" variant="secondary" disabled={!promptName.trim() || !promptText.trim()}>Save custom prompt</Button></div>
        </form>
        {message && <p className="text-sm" role="status">{message}</p>}
        {error && <p className="text-sm" role="alert">{error}</p>}
      </div>
    </Section>
  )
}
