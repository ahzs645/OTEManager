import { DEFAULT_CAPTION_PROMPT, type CaptionPrompt } from '../../shared/article-caption'

export const captionEndpoint = '/api/article-caption'
const preferenceKey = 'ote-caption-preferences-v2'
const previousPromptKey = 'ote-caption-prompt-v1'

export const standardCaptionPrompts: CaptionPrompt[] = [
  { name: 'Standard caption', text: DEFAULT_CAPTION_PROMPT },
  { name: 'Short caption', text: 'Write a single short sentence identifying what is visible and how it relates to the article.' },
  { name: 'Context first', text: 'Write up to two sentences. Give the useful article context first, then describe the relevant detail visible in the photo.' },
]

export type CaptionPreferences = { model: string; prompts: CaptionPrompt[]; promptName: string }

export function readCaptionPreferences(): CaptionPreferences {
  const defaults = { model: '', prompts: [], promptName: standardCaptionPrompts[0].name }
  try {
    const saved = localStorage.getItem(preferenceKey)
    if (saved) return { ...defaults, ...JSON.parse(saved) }
    const previous = localStorage.getItem(previousPromptKey)?.trim()
    if (previous) return { ...defaults, prompts: [{ name: 'Previous caption prompt', text: previous }], promptName: 'Previous caption prompt' }
  } catch { /* Settings are local to the browser. */ }
  return defaults
}

export function saveCaptionPreferences(preferences: CaptionPreferences) {
  localStorage.setItem(preferenceKey, JSON.stringify(preferences))
}
