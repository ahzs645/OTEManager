import { Link } from '@tanstack/react-router'
import { Paperclip, Image, EyeOff, DollarSign } from 'lucide-react'
import { StatusBadge, TierBadge, formatDate, Avatar } from '~/components/Layout'
import type { Article } from './types'
import { ArticleLabelBadges } from './ArticleLabelBadges'
import { articleDisplayAuthor, articleDisplaySubmitted, readSourceProvenance, sourceRecoveryLabel } from '~/lib/source-archive-display'

interface ArticleRowProps {
  article: Article
}

export function ArticleRow({ article }: ArticleRowProps) {
  const authorName = articleDisplayAuthor(article)
  const source = readSourceProvenance(article.sourceProvenance)

  return (
    <Link
      to="/article/$articleId"
      params={{ articleId: article.id }}
      className="article-grid"
      style={{
        padding: '0.75rem 1rem',
        borderBottom: '0.5px solid var(--border-subtle)',
        transition: 'background 150ms ease',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-subtle)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      {/* Title */}
      <div className="min-w-0">
        <span
          className="text-sm font-medium truncate block"
          style={{ color: 'var(--fg-default)' }}
          title={article.title}
        >
          {article.title}
        </span>
        <ArticleLabelBadges labels={article.labels} />
        {source && <span className="block text-xs mt-1" style={{ color: 'var(--fg-muted)' }}>{sourceRecoveryLabel(source.recoveryStatus)}</span>}
        {/* Phones hide the author and date columns, so show them here */}
        <span className="text-xs truncate block md:hidden" style={{ color: 'var(--fg-muted)' }}>
          {authorName} · {formatDate(articleDisplaySubmitted(article))}
        </span>
      </div>

      {/* Author */}
      <div className="flex items-center gap-2 min-w-0 article-col-wide">
        <Avatar name={authorName} size="sm" />
        <div className="min-w-0">
          <span
            className="text-sm truncate block"
            style={{ color: 'var(--fg-default)' }}
            title={authorName}
          >
            {authorName}
          </span>
        </div>
      </div>

      {/* Volume/Issue */}
      <div className="article-col-wide">
        {(() => {
          // Check new publicationIssue relationship first, then fall back to legacy fields
          const volNum = article.publicationIssue?.volume?.volumeNumber ?? article.volume
          const issNum = article.publicationIssue?.issueNumber ?? article.issue

          if (volNum || issNum) {
            return (
              <span
                className="text-xs tabular-nums px-1.5 py-0.5 rounded"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--fg-muted)',
                }}
              >
                {volNum && `V${volNum}`}
                {volNum && issNum && '/'}
                {issNum && `#${issNum}`}
              </span>
            )
          }
          return <span className="text-xs" style={{ color: 'var(--fg-faint)' }}>—</span>
        })()}
      </div>

      {/* Status */}
      <div>
        <StatusBadge status={article.internalStatus} />
      </div>

      {/* Date */}
      <div className="article-col-wide">
        <span
          className="text-xs tabular-nums"
          style={{ color: 'var(--fg-muted)' }}
        >
          {formatDate(articleDisplaySubmitted(article))}
        </span>
      </div>

      {/* Tier */}
      <div className="article-col-wide">
        <TierBadge tier={article.articleTier} />
      </div>

      {/* Info Icons */}
      <div className="flex items-center justify-end gap-1 article-col-wide">
        {article.attachments?.length > 0 && (
          <span
            style={{ color: 'var(--fg-faint)' }}
            title={`${article.attachments.length} attachments`}
          >
            <Paperclip className="w-3.5 h-3.5" />
          </span>
        )}
        {article.multimediaTypes?.length > 0 && (
          <span
            style={{ color: 'var(--fg-faint)' }}
            title={`Multimedia: ${article.multimediaTypes.map((m) => m.multimediaType).join(', ')}`}
          >
            <Image className="w-3.5 h-3.5" />
          </span>
        )}
        {article.prefersAnonymity && (
          <span style={{ color: 'var(--fg-faint)' }} title="Prefers anonymity">
            <EyeOff className="w-3.5 h-3.5" />
          </span>
        )}
        {article.paymentStatus && (
          <span style={{ color: 'var(--status-success)' }} title="Paid">
            <DollarSign className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
    </Link>
  )
}
