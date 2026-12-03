import { useState, useEffect, useRef, useCallback, useImperativeHandle, type Ref } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { Check, Save, Download } from 'lucide-react'
import { Button, LoadingSpinner, Section } from '~/components/Layout'
import { updateArticleContent } from '~/lib/mutations'
import { useTrackUnsaved } from './UnsavedChangesContext'
import { EditPreviewToggle } from './MarkdownPreview'
import { ArticleWritingEditor } from './ArticleWritingEditor'

export interface ContentEditorHandle {
  getDraft(): string
  replaceAndSave(content: string): Promise<void>
}

interface ContentEditorProps {
  articleId: string
  initialContent: string
  initialSavedContent?: string
  documentError?: string | null
  title?: string
  ref?: Ref<ContentEditorHandle>
}

export function ContentEditor({
  articleId, initialContent, initialSavedContent = initialContent, documentError, title = 'Article Content', ref,
}: ContentEditorProps) {
  const [content, setContent] = useState(initialContent)
  const [savedContent, setSavedContent] = useState(initialSavedContent)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const contentRef = useRef(initialContent)
  const savedContentRef = useRef(initialSavedContent)
  const loadedContent = useRef({ initialContent, initialSavedContent })
  const pending = useRef<Promise<boolean> | null>(null)
  const untouchedWordDraft = useRef(initialContent !== initialSavedContent)
  const isSaved = content === savedContent
  useTrackUnsaved('content', 'Content', isSaving || (!isSaved && !untouchedWordDraft.current))

  useEffect(() => {
    const previous = loadedContent.current
    if (previous.initialContent === initialContent && previous.initialSavedContent === initialSavedContent) return
    loadedContent.current = { initialContent, initialSavedContent }
    if (pending.current || (!untouchedWordDraft.current && contentRef.current !== savedContentRef.current)) return

    contentRef.current = initialContent
    savedContentRef.current = initialSavedContent
    untouchedWordDraft.current = initialContent !== initialSavedContent
    setContent(initialContent)
    setSavedContent(initialSavedContent)
    setError('')
  }, [initialContent, initialSavedContent])

  const handleContentChange = useCallback((newContent: string) => {
    untouchedWordDraft.current = false
    contentRef.current = newContent
    setContent(newContent)
    setError('')
  }, [])

  const handleSave = useCallback(async () => {
    if (pending.current) return pending.current
    const saveContent = contentRef.current
    if (saveContent === savedContentRef.current) return true
    untouchedWordDraft.current = false
    setIsSaving(true)
    setError('')
    pending.current = Promise.resolve().then(async () => {
      try {
        const result = await updateArticleContent({ data: { articleId, content: saveContent } })
        if (!result.success) throw new Error(result.error)
        savedContentRef.current = saveContent
        setSavedContent(saveContent)
        return true
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save article content.')
        return false
      } finally {
        pending.current = null
        setIsSaving(false)
      }
    })
    return pending.current
  }, [articleId])

  const flushDraft = useCallback(async () => {
    while (pending.current || contentRef.current !== savedContentRef.current) {
      if (!(await handleSave())) return contentRef.current === savedContentRef.current
    }
    return true
  }, [handleSave])

  useImperativeHandle(ref, () => ({
    getDraft: () => contentRef.current,
    async replaceAndSave(markdown) {
      handleContentChange(markdown)
      await flushDraft()
    },
  }), [handleContentChange, flushDraft])

  const shouldBlock = useCallback(async ({ current, next }: {
    current: { pathname: string }
    next: { pathname: string }
  }) => {
    if (current.pathname === next.pathname) return false
    if (untouchedWordDraft.current || (await flushDraft())) return false
    return !window.confirm('Your latest article edits could not be saved. Leave this page anyway?')
  }, [flushDraft])
  useBlocker({ shouldBlockFn: shouldBlock, enableBeforeUnload: false })

  const shouldAutosave = !isSaved && !isSaving && !untouchedWordDraft.current
  useEffect(() => {
    if (!shouldAutosave || error) return
    const timer = window.setTimeout(() => void handleSave(), 900)
    return () => window.clearTimeout(timer)
  }, [content, shouldAutosave, error, handleSave])

  useEffect(() => {
    if (!shouldAutosave || error) return
    // Save periodically even when the editor is typing continuously.
    const timer = window.setTimeout(() => void handleSave(), 8000)
    return () => window.clearTimeout(timer)
  }, [shouldAutosave, error, handleSave])

  useEffect(() => {
    const saveOnReconnect = () => {
      if (!untouchedWordDraft.current) void flushDraft()
    }
    window.addEventListener('online', saveOnReconnect)
    return () => window.removeEventListener('online', saveOnReconnect)
  }, [flushDraft])

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0
  const charCount = content.length

  return (
    <Section
      title={title}
      className="article-content-section"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {wordCount} words · {charCount} chars
          </span>
          <EditPreviewToggle preview={showPreview} onChange={setShowPreview} />
          <a
            href={`/api/exportArticle/${articleId}`}
            download
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.5rem' }}
            title="Download as Word document"
          >
            <Download className="w-3 h-3" />
          </a>
          <Button
            onClick={() => handleSave()}
            disabled={isSaving || isSaved}
            variant={isSaved ? 'secondary' : 'primary'}
            size="sm"
          >
            {isSaving ? (
              <>
                <LoadingSpinner size="sm" />
                Saving...
              </>
            ) : isSaved ? (
              <>
                <Check className="w-3 h-3" />
                Saved
              </>
            ) : (
              <>
                <Save className="w-3 h-3" />
                {error ? 'Retry save' : 'Save'}
              </>
            )}
          </Button>
        </div>
      }
    >
      {documentError && isSaved && !savedContent.trim() && (
        <p className="mb-3 text-sm" role="status">{documentError}</p>
      )}
      {error && !isSaved && (
        <p className="mb-3 text-sm" role="alert">Could not save your latest changes. {error}</p>
      )}
      <ArticleWritingEditor value={content} onChange={handleContentChange} readOnly={showPreview} />
    </Section>
  )
}
