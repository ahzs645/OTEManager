import { useState, useEffect, useRef, useCallback, useImperativeHandle, type Ref } from 'react'
import { Check, Save, Download } from 'lucide-react'
import { Button, LoadingSpinner, Section } from '~/components/Layout'
import { updateArticleContent } from '~/lib/mutations'
import { useTrackUnsaved } from './UnsavedChangesContext'
import { EditPreviewToggle, MarkdownPreview } from './MarkdownPreview'
import { ArticleWritingEditor } from './ArticleWritingEditor'

export interface ContentEditorHandle {
  getDraft(): string
  replaceAndSave(content: string): Promise<void>
}

interface ContentEditorProps {
  articleId: string
  initialContent: string
  initialSavedContent?: string
  documentSource?: { name: string; error: string | null } | null
  title?: string
  ref?: Ref<ContentEditorHandle>
}

export function ContentEditor({
  articleId, initialContent, initialSavedContent = initialContent, documentSource, title = 'Article Content', ref,
}: ContentEditorProps) {
  const [content, setContent] = useState(initialContent)
  const [savedContent, setSavedContent] = useState(initialSavedContent)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const contentRef = useRef(initialContent)
  const savedContentRef = useRef(initialSavedContent)
  const pending = useRef<Promise<void> | null>(null)
  const untouchedWordDraft = useRef(documentSource && !documentSource.error && initialContent !== initialSavedContent)
  const isSaved = content === savedContent
  useTrackUnsaved('content', 'Content', !isSaved && !untouchedWordDraft.current)

  const handleContentChange = useCallback((newContent: string) => {
    untouchedWordDraft.current = false
    contentRef.current = newContent
    setContent(newContent)
  }, [])

  const handleSave = useCallback(async () => {
    if (pending.current) return pending.current
    const saveContent = contentRef.current
    if (saveContent === savedContentRef.current) return
    setIsSaving(true)
    setError('')
    pending.current = (async () => {
      try {
        const result = await updateArticleContent({ data: { articleId, content: saveContent } })
        if (!result.success) throw new Error(result.error)
        savedContentRef.current = saveContent
        untouchedWordDraft.current = false
        setSavedContent(saveContent)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save article content.')
      } finally {
        pending.current = null
        setIsSaving(false)
      }
    })()
    return pending.current
  }, [articleId])

  useImperativeHandle(ref, () => ({
    getDraft: () => contentRef.current,
    async replaceAndSave(markdown) {
      handleContentChange(markdown)
      await pending.current
      await handleSave()
    },
  }), [handleContentChange, handleSave])

  useEffect(() => {
    const autoSaveInterval = setInterval(() => {
      if (contentRef.current !== savedContentRef.current && !untouchedWordDraft.current) {
        void handleSave()
      }
    }, 5000)

    return () => clearInterval(autoSaveInterval)
  }, [handleSave])

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0
  const charCount = content.length

  return (
    <Section
      title={title}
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
                Save
              </>
            )}
          </Button>
        </div>
      }
    >
      {documentSource && (documentSource.error || untouchedWordDraft.current) && (
        <p className="mb-3 text-sm" style={{ color: 'var(--fg-muted)' }}>
          {documentSource.error || `Loaded from ${documentSource.name}. Save to store it as article content.`}
        </p>
      )}
      {error && <p className="mb-3 text-sm" role="alert">{error}</p>}
      {showPreview ? (
        <div
          className="min-h-[400px] p-4"
          style={{ border: '1px solid var(--border-default)', borderRadius: '6px' }}
        >
          <MarkdownPreview content={content} />
        </div>
      ) : (
        <ArticleWritingEditor value={content} onChange={handleContentChange} />
      )}
    </Section>
  )
}
