import { useState, useRef, useEffect, useCallback } from 'react'
import { useRouter } from '@tanstack/react-router'
import { createPortal } from 'react-dom'
import { FileText, Download, Wand2, Eye, FileEdit, MessageSquare, X, Upload, Trash2 } from 'lucide-react'
import { Section, LoadingSpinner } from '~/components/Layout'
import { fileUrl } from '~/lib/files'
import { deleteAttachment } from '~/lib/mutations'

interface Document {
  id: string
  filePath: string
  originalFileName: string
  fileSize: number | null
}

interface DocumentListProps {
  documents: Document[]
  articleId: string
  onConvertToMarkdown: (content: string) => void | Promise<void>
  onConvertToFeedback?: (content: string) => void
}

export function DocumentList({
  documents,
  articleId,
  onConvertToMarkdown,
  onConvertToFeedback,
}: DocumentListProps) {
  const [isConverting, setIsConverting] = useState<string | null>(null)
  const [showMenu, setShowMenu] = useState<string | null>(null)
  const menuButtonRefs = useRef<Record<string, HTMLButtonElement>>({})

  const getMenuPosition = useCallback(
    (attachmentId: string) => {
      const btn = menuButtonRefs.current[attachmentId]
      if (!btn) return {}
      const rect = btn.getBoundingClientRect()
      const viewport = document.documentElement
      const width = Math.min(224, viewport.clientWidth - 16)
      const left = Math.max(8, Math.min(rect.right - width, viewport.clientWidth - width - 8))
      const below = viewport.clientHeight - rect.bottom - 12
      const above = rect.top - 12
      const openAbove = below < 102 && above > below
      return {
        width,
        left,
        maxHeight: Math.max(40, openAbove ? above : below),
        ...(openAbove ? { bottom: viewport.clientHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      }
    },
    [],
  )
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null)
  const [previewFileName, setPreviewFileName] = useState<string | null>(null)
  const [isLoadingPreview, setIsLoadingPreview] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [isDeleting, setIsDeleting] = useState<string | null>(null)
  const [localDocuments, setLocalDocuments] = useState(documents)
  const previewContainerRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  // Keep local documents in sync when the route data is refreshed
  useEffect(() => {
    setLocalDocuments(documents)
  }, [documents])

  const handleDelete = async (attachmentId: string) => {
    if (!confirm('Are you sure you want to delete this document?')) return
    setIsDeleting(attachmentId)
    try {
      const result = await deleteAttachment({ data: { attachmentId } })
      if (result.success) {
        setLocalDocuments((prev) => prev.filter((d) => d.id !== attachmentId))
        if (previewAttachmentId === attachmentId) {
          setPreviewAttachmentId(null)
          setPreviewFileName(null)
        }
      } else {
        alert('Failed to delete document: ' + (result.error || 'Unknown error'))
      }
    } catch (error) {
      console.error('Failed to delete document:', error)
      alert('Failed to delete document')
    } finally {
      setIsDeleting(null)
    }
  }

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  const uploadFile = async (file: File) => {
    setIsUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('articleId', articleId)
      formData.append('attachmentType', 'word_document')

      const response = await fetch('/api/uploadAttachment', {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()
      if (!response.ok) {
        alert(data.error || 'Failed to upload document')
      } else {
        await router.invalidate()
      }
    } catch (error) {
      console.error('Upload error:', error)
      alert('Failed to upload document')
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    await uploadFile(file)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    const files = e.dataTransfer.files
    if (files.length > 0) {
      const file = files[0]
      const validTypes = [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
      ]
      if (!validTypes.includes(file.type)) {
        alert('Please drop a Word document (.doc or .docx)')
        return
      }
      await uploadFile(file)
    }
  }

  const convertDocument = async (
    attachmentId: string,
    format: 'markdown' | 'html',
  ): Promise<{ success: boolean; content?: string; error?: string }> => {
    const response = await fetch(`/api/convertDocx/${attachmentId}?format=${format}`)
    const data = await response.json()
    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to convert' }
    }
    return { success: true, content: data.content }
  }

  const handleConvertToContent = async (attachmentId: string) => {
    setIsConverting(attachmentId)
    setShowMenu(null)
    try {
      const result = await convertDocument(attachmentId, 'markdown')
      if (result.success && result.content) {
        await onConvertToMarkdown(result.content)
      } else {
        alert('Failed to convert document: ' + (result.error || 'Unknown error'))
      }
    } catch (error) {
      console.error('Failed to convert document:', error)
      alert('Failed to convert document')
    } finally {
      setIsConverting(null)
    }
  }

  const handleConvertToFeedback = async (attachmentId: string) => {
    if (!onConvertToFeedback) return
    setIsConverting(attachmentId)
    setShowMenu(null)
    try {
      const result = await convertDocument(attachmentId, 'markdown')
      if (result.success && result.content) {
        onConvertToFeedback(result.content)
      } else {
        alert('Failed to convert document: ' + (result.error || 'Unknown error'))
      }
    } catch (error) {
      console.error('Failed to convert document:', error)
      alert('Failed to convert document')
    } finally {
      setIsConverting(null)
    }
  }

  const handlePreview = (attachmentId: string, fileName: string) => {
    if (previewAttachmentId === attachmentId) {
      // Toggle off if same document
      closePreview()
    } else {
      setPreviewAttachmentId(attachmentId)
      setPreviewFileName(fileName)
      setIsLoadingPreview(true)
    }
  }

  const closePreview = () => {
    setPreviewAttachmentId(null)
    setPreviewFileName(null)
    setIsLoadingPreview(false)
  }

  // Load docx-preview when preview is opened
  useEffect(() => {
    if (!previewAttachmentId || !previewContainerRef.current) return

    const loadPreview = async () => {
      try {
        const response = await fetch(`/api/convertDocx/${previewAttachmentId}?format=raw`)
        if (!response.ok) {
          const data = await response.json().catch(() => null)
          throw new Error(data?.error || 'Failed to fetch document')
        }

        // Plain-text attachments (e.g. caption files) are shown as-is
        if (response.headers.get('Content-Type')?.startsWith('text/plain')) {
          const text = await response.text()
          if (previewContainerRef.current) {
            const pre = document.createElement('pre')
            pre.textContent = text
            pre.style.cssText =
              'margin: 0; padding: 1.5rem; white-space: pre-wrap; font-size: 0.875rem; color: var(--fg-default); background: var(--bg-surface);'
            previewContainerRef.current.replaceChildren(pre)
          }
          return
        }

        const docxPreview = await import('docx-preview')
        const blob = await response.blob()

        if (previewContainerRef.current) {
          previewContainerRef.current.innerHTML = ''
          await docxPreview.renderAsync(blob, previewContainerRef.current, undefined, {
            className: 'docx-preview',
            inWrapper: true,
            ignoreWidth: false,
            ignoreHeight: false,
            ignoreFonts: false,
            breakPages: true,
            ignoreLastRenderedPageBreak: true,
            experimental: false,
            trimXmlDeclaration: true,
            useBase64URL: true,
            renderHeaders: true,
            renderFooters: true,
            renderFootnotes: true,
            renderEndnotes: true,
          })
        }
      } catch (error) {
        console.error('Failed to load preview:', error)
        if (previewContainerRef.current) {
          const message = document.createElement('div')
          message.textContent =
            error instanceof Error && error.message !== 'Failed to fetch document'
              ? error.message
              : 'Failed to load document preview'
          message.style.cssText = 'padding: 2rem; text-align: center; color: var(--fg-muted);'
          previewContainerRef.current.replaceChildren(message)
        }
      } finally {
        setIsLoadingPreview(false)
      }
    }

    loadPreview()
  }, [previewAttachmentId])

  return (
    <>
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        hidden
      />

      <Section
        title={`Documents (${localDocuments.length})`}
        noPadding
        action={
          <button
            onClick={handleUploadClick}
            disabled={isUploading}
            className="btn btn-ghost !p-1.5"
            title="Upload document"
          >
            {isUploading ? <LoadingSpinner size="sm" /> : <Upload className="w-4 h-4" />}
          </button>
        }
      >
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={isDragOver ? 'ring-2 ring-inset rounded-lg' : ''}
          style={isDragOver ? { '--tw-ring-color': 'var(--accent)', background: 'var(--accent-subtle)' } as React.CSSProperties : {}}
        >
          {localDocuments.length === 0 ? (
            <div
              className={`px-4 py-6 text-center transition-colors ${isDragOver ? 'bg-[var(--accent-subtle)]' : ''}`}
            >
              <FileText className="w-8 h-8 mx-auto mb-2" style={{ color: isDragOver ? 'var(--accent)' : 'var(--fg-faint)' }} />
              <p className="text-sm" style={{ color: isDragOver ? 'var(--accent)' : 'var(--fg-muted)' }}>
                {isDragOver ? 'Drop document here' : 'No documents attached'}
              </p>
              {!isDragOver && (
                <button
                  onClick={handleUploadClick}
                  disabled={isUploading}
                  className="btn btn-secondary btn-sm mt-2"
                >
                  <Upload className="w-4 h-4" />
                  Upload Document
                </button>
              )}
              <p className="text-xs mt-2" style={{ color: 'var(--fg-faint)' }}>
                or drag and drop a Word document
              </p>
            </div>
          ) : null}
          {localDocuments.map((attachment, index) => (
            <div
              key={attachment.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              style={{
                borderBottom:
                  index < localDocuments.length - 1 || previewAttachmentId
                    ? '0.5px solid var(--border-subtle)'
                    : 'none',
              }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="icon-container shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--fg-default)' }}>
                    {attachment.originalFileName}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                    {attachment.fileSize && <>{(attachment.fileSize / 1024).toFixed(1)} KB</>}
                  </p>
                </div>
              </div>
              <div className="relative flex shrink-0 items-center gap-1 self-end sm:self-auto">
                {isConverting === attachment.id ? (
                  <div className="btn btn-ghost !p-2">
                    <LoadingSpinner size="sm" />
                  </div>
                ) : (
                  <>
                    {/* Preview Button */}
                    <button
                      onClick={() => handlePreview(attachment.id, attachment.originalFileName)}
                      className={`btn btn-ghost !p-2 ${previewAttachmentId === attachment.id ? 'bg-[var(--bg-subtle)]' : ''}`}
                      title="Preview document"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    {/* Convert Options Menu */}
                    <div className="relative">
                      <button
                        ref={(el) => {
                          if (el) menuButtonRefs.current[attachment.id] = el
                        }}
                        onClick={() =>
                          setShowMenu(showMenu === attachment.id ? null : attachment.id)
                        }
                        className="btn btn-ghost !p-2"
                        title="Insert to content"
                        aria-expanded={showMenu === attachment.id}
                      >
                        <Wand2 className="w-4 h-4" />
                      </button>
                      {showMenu === attachment.id &&
                        createPortal(
                          <>
                            <div
                              className="fixed inset-0 z-[9999]"
                              onClick={() => setShowMenu(null)}
                            />
                            <div
                              className="fixed z-[10000] overflow-auto overscroll-contain rounded-md py-1 shadow-lg"
                              style={{
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-default)',
                                ...getMenuPosition(attachment.id),
                              }}
                            >
                              <button
                                onClick={() => handleConvertToContent(attachment.id)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-[var(--bg-subtle)]"
                                style={{ color: 'var(--fg-default)' }}
                              >
                                <FileEdit className="w-4 h-4" />
                                Insert to Article Content
                              </button>
                              {onConvertToFeedback && (
                                <button
                                  onClick={() => handleConvertToFeedback(attachment.id)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-[var(--bg-subtle)]"
                                  style={{ color: 'var(--fg-default)' }}
                                >
                                  <MessageSquare className="w-4 h-4" />
                                  Insert to Feedback Letter
                                </button>
                              )}
                            </div>
                          </>,
                          document.body,
                        )}
                    </div>
                  </>
                )}
                <a
                  href={fileUrl(attachment.filePath)}
                  download={attachment.originalFileName}
                  className="btn btn-ghost !p-2"
                  title="Download"
                >
                  <Download className="w-4 h-4" />
                </a>
                <button
                  onClick={() => handleDelete(attachment.id)}
                  disabled={isDeleting === attachment.id}
                  className="btn btn-ghost !p-2"
                  title="Delete document"
                  style={{ color: 'var(--status-error)' }}
                >
                  {isDeleting === attachment.id ? (
                    <LoadingSpinner size="sm" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          ))}

          {/* Inline Preview Panel */}
          {previewAttachmentId && (
            <div
              className="border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {/* Preview Header */}
              <div
                className="flex items-center justify-between px-4 py-2"
                style={{
                  background: 'var(--bg-subtle)',
                  borderBottom: '0.5px solid var(--border-subtle)',
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Eye className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                  <span className="text-xs font-medium [overflow-wrap:anywhere]" style={{ color: 'var(--fg-muted)' }}>
                    {previewFileName}
                  </span>
                </div>
                <button
                  onClick={closePreview}
                  className="btn btn-ghost !p-1"
                  title="Close preview"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Preview Content */}
              <div
                className="relative"
                style={{
                  background: '#f8f9fa',
                  minHeight: '400px',
                  maxHeight: '600px',
                  overflow: 'auto',
                }}
              >
                {isLoadingPreview && (
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ background: '#f8f9fa' }}
                  >
                    <LoadingSpinner />
                  </div>
                )}
                <div
                  ref={previewContainerRef}
                  className="docx-preview-container"
                />
              </div>
            </div>
          )}
        </div>
      </Section>

      {/* Styles for docx-preview */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .docx-preview-container .docx-wrapper {
              background: white;
              padding: 16px;
            }
            .docx-preview-container .docx-wrapper > section.docx {
              box-shadow: 0 1px 3px rgba(0,0,0,0.08);
              margin: 16px auto;
              background: white;
              border-radius: 4px;
            }
          `,
        }}
      />
    </>
  )
}
