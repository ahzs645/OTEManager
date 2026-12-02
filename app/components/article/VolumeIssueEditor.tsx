import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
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

  const selectedVolume = volumes.find((v) => v.id === selectedVolumeId)
  const availableIssues = selectedVolume?.issues || []
  const hasChanges = selectedIssueId !== savedIssueId
  const { latest, newest } = publicationShortcuts(volumes)
  const shortcutOptions = [
    ['latest', 'Latest in series', latest],
    ['newest', 'Most recently created', newest],
  ] as const
  const volumeOptions = (
    <>
      <option value="">Select volume...</option>
      {shortcutOptions.map(([key, label, target]) => target && (
        <option key={key} value={key}>
          {label} (Vol. {target.volume.volumeNumber}, Issue {target.issue.issueNumber})
        </option>
      ))}
      {volumes.map((volume) => (
        <option key={volume.id} value={volume.id}>
          Volume {volume.volumeNumber}
          {volume.year ? ` (${volume.year})` : ''}
        </option>
      ))}
    </>
  )

  // Track unsaved changes globally
  useTrackUnsaved('publication', 'Publication', hasChanges)

  const handleVolumeChange = (volumeId: string) => {
    const shortcut = shortcutOptions.find(([key]) => key === volumeId)?.[2]
    if (shortcut) {
      void saveIssue(shortcut.issue.id, shortcut.volume.id)
      return
    }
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

  // Inline variant
  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
          Publication:
        </span>

        {/* Volume Dropdown */}
        <div className="relative">
          <select
            aria-label="Volume or issue shortcut"
            value={selectedVolumeId}
            onChange={(e) => handleVolumeChange(e.target.value)}
            disabled={isSaving}
            className="select-trigger pr-7 text-sm"
            style={{ minWidth: '130px', padding: '0.35rem 0.5rem' }}
          >
            {volumeOptions}
          </select>
          <ChevronDown
            className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none"
            style={{ color: 'var(--fg-faint)' }}
          />
        </div>

        {/* Issue Dropdown */}
        {selectedVolumeId && (
          <div className="relative">
            <select
              aria-label="Issue"
              value={selectedIssueId}
              onChange={(e) => handleIssueChange(e.target.value)}
              className="select-trigger pr-7 text-sm"
              style={{ minWidth: '120px', padding: '0.35rem 0.5rem' }}
              disabled={isSaving || availableIssues.length === 0}
            >
              <option value="">
                {availableIssues.length === 0 ? 'No issues' : 'Select issue...'}
              </option>
              {availableIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  Issue {issue.issueNumber}
                  {issue.title ? ` - ${issue.title}` : ''}
                </option>
              ))}
            </select>
            <ChevronDown
              className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none"
              style={{ color: 'var(--fg-faint)' }}
            />
          </div>
        )}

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
          className="block text-xs mb-1"
          style={{ color: 'var(--fg-muted)' }}
        >
          Volume
        </label>
        <div className="relative">
          <select
            aria-label="Volume or issue shortcut"
            value={selectedVolumeId}
            onChange={(e) => handleVolumeChange(e.target.value)}
            disabled={isSaving}
            className="select-trigger w-full pr-8"
          >
            {volumeOptions}
          </select>
          <ChevronDown
            className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
            style={{ color: 'var(--fg-faint)' }}
          />
        </div>
      </div>

      {/* Issue Dropdown - only shown when volume is selected */}
      {selectedVolumeId && (
        <div>
          <label
            className="block text-xs mb-1"
            style={{ color: 'var(--fg-muted)' }}
          >
            Issue
          </label>
          <div className="relative">
            <select
              aria-label="Issue"
              value={selectedIssueId}
              onChange={(e) => handleIssueChange(e.target.value)}
              className="select-trigger w-full pr-8"
              disabled={isSaving || availableIssues.length === 0}
            >
              <option value="">
                {availableIssues.length === 0 ? 'No issues in this volume' : 'Select issue...'}
              </option>
              {availableIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  Issue {issue.issueNumber}
                  {issue.title ? ` - ${issue.title}` : ''}
                </option>
              ))}
            </select>
            <ChevronDown
              className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
              style={{ color: 'var(--fg-faint)' }}
            />
          </div>
        </div>
      )}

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
