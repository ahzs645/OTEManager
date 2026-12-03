import { useId, useRef, useState, type MouseEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { Combobox } from '~/components/Combobox'
import { LoadingSpinner } from '~/components/Layout'
import { updateArticleIssue } from '~/lib/mutations'
import { useTrackUnsaved } from './UnsavedChangesContext'
import { publicationShortcuts, type VolumeWithIssues } from '../../../shared/publication-shortcuts'

type CurrentIssue = {
  id: string
  issueNumber: number
  title: string | null
  volume: {
    id: string
    volumeNumber: number
  }
} | null

interface VolumeIssueEditorProps {
  articleId: string
  volumes: VolumeWithIssues[]
  currentIssueId: string | null
  currentIssue: CurrentIssue
  /** 'sidebar' shows stacked dropdowns, 'inline' shows horizontal layout */
  variant?: 'sidebar' | 'inline'
  /** Callback when issue is saved - receives the new issue data */
  onSave?: (newIssue: CurrentIssue) => void
}

export function VolumeIssueEditor({
  articleId,
  volumes,
  currentIssueId,
  currentIssue,
  variant = 'sidebar',
  onSave,
}: VolumeIssueEditorProps) {
  const initialVolumeId = currentIssue?.volume?.id || ''

  const [selectedVolumeId, setSelectedVolumeId] = useState<string>(initialVolumeId)
  const [selectedIssueId, setSelectedIssueId] = useState<string>(currentIssueId || '')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [savedIssueId, setSavedIssueId] = useState<string>(currentIssueId || '')
  const fieldId = useId()
  const shortcutMenu = useRef<HTMLDivElement>(null)

  const selectedVolume = volumes.find((v) => v.id === selectedVolumeId)
  const availableIssues = selectedVolume?.issues || []
  const hasChanges = selectedIssueId !== savedIssueId
  const { latest, newest } = publicationShortcuts(volumes)
  const volumeOptions = [
    { value: '', label: 'Select volume…' },
    ...volumes.map((volume) => ({
      value: volume.id,
      label: `Volume ${volume.volumeNumber}${volume.year ? ` (${volume.year})` : ''}`,
    })),
  ]
  const issueOptions = [
    { value: '', label: availableIssues.length ? 'Select issue…' : 'No issues in this volume' },
    ...availableIssues.map((issue) => ({
      value: issue.id,
      label: `Issue ${issue.issueNumber}${issue.title ? ` - ${issue.title}` : ''}`,
    })),
  ]

  // Track unsaved changes globally
  useTrackUnsaved('publication', 'Publication', hasChanges)

  const handleVolumeChange = (volumeId: string) => {
    setSaveError('')
    setSelectedVolumeId(volumeId)
    setSelectedIssueId('')
  }

  const handleIssueChange = async (issueId: string) => {
    setSelectedIssueId(issueId)
    // Auto-save when issue is selected
    if (issueId) {
      await saveIssue(issueId)
    }
  }

  const saveIssue = async (issueId: string, volumeId = selectedVolumeId) => {
    setSelectedVolumeId(volumeId)
    setSelectedIssueId(issueId)
    setSaveError('')
    if (issueId === savedIssueId) return
    setIsSaving(true)
    try {
      const result = await updateArticleIssue({
        data: {
          articleId,
          issueId: issueId || null,
        },
      })
      if (result.success) {
        setSavedIssueId(issueId)
        // Build the new issue object for the callback
        const volume = volumes.find((v) => v.id === volumeId)
        if (issueId && volume) {
          const issue = volume.issues.find((i) => i.id === issueId)
          if (issue) {
            onSave?.({
              id: issue.id,
              issueNumber: issue.issueNumber,
              title: issue.title,
              volume: {
                id: volume.id,
                volumeNumber: volume.volumeNumber,
              },
            })
          }
        } else {
          onSave?.(null)
        }
      } else throw new Error(result.error)
    } catch (error) {
      setSelectedVolumeId(currentIssue?.volume.id ?? '')
      setSelectedIssueId(savedIssueId)
      setSaveError(error instanceof Error ? error.message : 'Could not save publication assignment.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleClear = () => saveIssue('', '')

  const positionShortcutMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const menu = shortcutMenu.current
    const group = event.currentTarget.parentElement
    if (!menu || !group) return
    const bounds = group.getBoundingClientRect()
    const viewportWidth = document.documentElement.clientWidth
    const width = Math.min(240, viewportWidth - 16)
    const openAbove = window.innerHeight - bounds.bottom < 80 && bounds.top > 80
    menu.style.width = `${width}px`
    menu.style.left = `${window.scrollX + Math.max(8, Math.min(bounds.left, viewportWidth - width - 8))}px`
    menu.style.top = `${window.scrollY + (openAbove ? bounds.top - 6 : bounds.bottom + 6)}px`
    menu.style.transform = openAbove ? 'translateY(-100%)' : ''
  }

  // No volumes message
  if (volumes.length === 0) {
    if (variant === 'inline') {
      return (
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            No volumes configured.
          </span>
          <Link
            to="/publications"
            className="text-xs"
            style={{ color: 'var(--accent)' }}
          >
            Create volumes →
          </Link>
        </div>
      )
    }

    return (
      <div className="space-y-3">
        <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
          No publication volumes configured yet.
        </p>
        <Link
          to="/publications"
          className="text-xs"
          style={{ color: 'var(--accent)' }}
        >
          Go to Publications to create volumes →
        </Link>
      </div>
    )
  }

  const volumePicker = (
    <Combobox
      id={`${fieldId}-volume`}
      aria-label="Volume"
      value={selectedVolumeId}
      onChange={handleVolumeChange}
      options={volumeOptions}
      disabled={isSaving}
      className={variant === 'inline' ? 'publication-volume-picker' : 'w-full'}
    />
  )
  const issuePicker = selectedVolumeId && (
    <Combobox
      id={`${fieldId}-issue`}
      aria-label="Issue"
      value={selectedIssueId}
      onChange={handleIssueChange}
      options={issueOptions}
      disabled={isSaving || availableIssues.length === 0}
      className={variant === 'inline' ? 'publication-issue-picker' : 'w-full'}
    />
  )
  const issueLabel = (target: NonNullable<typeof latest>) =>
    `Volume ${target.volume.volumeNumber} · Issue ${target.issue.issueNumber}`
  const shortcuts = latest && (
    <div className="publication-shortcuts">
      <button
        type="button"
        className="btn btn-secondary"
        title={issueLabel(latest)}
        onClick={() => void saveIssue(latest.issue.id, latest.volume.id)}
        disabled={isSaving}
      >
        Latest in series
      </button>
      {newest && (
        <>
          <button
            type="button"
            className="btn btn-secondary"
            aria-label="More publication shortcuts"
            title="More publication shortcuts"
            popoverTarget={`${fieldId}-shortcuts`}
            onClick={positionShortcutMenu}
            disabled={isSaving}
          >
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <div
            id={`${fieldId}-shortcuts`}
            ref={shortcutMenu}
            popover="auto"
            className="publication-shortcuts-popover"
          >
            <button
              type="button"
              className="publication-shortcut-option"
              onClick={() => {
                shortcutMenu.current?.hidePopover()
                void saveIssue(newest.issue.id, newest.volume.id)
              }}
            >
              Most recently created
              <span>{issueLabel(newest)}</span>
            </button>
          </div>
        </>
      )}
    </div>
  )

  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
          Publication:
        </span>

        {volumePicker}
        {issuePicker}
        {shortcuts}

        {/* Saving indicator */}
        {isSaving && (
          <LoadingSpinner size="sm" />
        )}
        {saveError && <span className="text-xs" role="alert">{saveError}</span>}

        {/* Current assignment + Clear */}
        {currentIssue && !isSaving && (
          <button
            onClick={handleClear}
            disabled={isSaving}
            className="text-xs"
            style={{ color: 'var(--fg-faint)' }}
            title="Clear publication assignment"
          >
            Clear
          </button>
        )}
      </div>
    )
  }

  // Sidebar variant (default)
  return (
    <div className="space-y-3">
      {/* Volume Dropdown */}
      <div>
        <label
          htmlFor={`${fieldId}-volume`}
          className="block text-xs mb-1"
          style={{ color: 'var(--fg-muted)' }}
        >
          Volume
        </label>
        {volumePicker}
      </div>

      {/* Issue Dropdown - only shown when volume is selected */}
      {selectedVolumeId && (
        <div>
          <label
            htmlFor={`${fieldId}-issue`}
            className="block text-xs mb-1"
            style={{ color: 'var(--fg-muted)' }}
          >
            Issue
          </label>
          {issuePicker}
        </div>
      )}

      {shortcuts}
      {saveError && <p className="text-xs" role="alert">{saveError}</p>}

      {/* Saving indicator */}
      {isSaving && (
        <div className="flex items-center justify-center py-1">
          <LoadingSpinner size="sm" />
        </div>
      )}

      {/* Current assignment display */}
      {currentIssue && !isSaving && (
        <div className="flex items-center justify-between">
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            Volume {currentIssue.volume.volumeNumber} · Issue {currentIssue.issueNumber}
            {currentIssue.title && ` (${currentIssue.title})`}
          </p>
          <button
            onClick={handleClear}
            disabled={isSaving}
            className="text-xs"
            style={{ color: 'var(--fg-faint)' }}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}
