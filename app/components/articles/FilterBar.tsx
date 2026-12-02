import { Search } from 'lucide-react'
import { Input, Button } from '~/components/Layout'
import { FilterSelect } from './FilterSelect'
import { STATUS_OPTIONS, TIER_OPTIONS } from './types'
import { articleLabelKey } from '../../../shared/article-labels'

interface FilterBarProps {
  searchInput: string
  onSearchInputChange: (value: string) => void
  onSearchSubmit: (e: React.FormEvent) => void
  statusFilter: string
  tierFilter: string
  labelFilter: string
  labelOptions: string[]
  onFilterChange: (key: string, value: string) => void
  hasFilters: boolean
  onClearFilters: () => void
}

export function FilterBar({
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  statusFilter,
  tierFilter,
  labelFilter,
  labelOptions,
  onFilterChange,
  hasFilters,
  onClearFilters,
}: FilterBarProps) {
  const labelKey = articleLabelKey(labelFilter)
  const activeLabel = labelOptions.find((label) => articleLabelKey(label) === labelKey)
  const labels = labelFilter && !activeLabel ? [...labelOptions, labelFilter] : labelOptions

  return (
    <div
      className="flex flex-wrap items-center gap-2 p-3 rounded-lg"
      style={{
        background: 'var(--bg-surface)',
        border: '0.5px solid var(--border-default)',
      }}
    >
      {/* Search */}
      <form onSubmit={onSearchSubmit} className="flex-1 min-w-48">
        <Input
          placeholder="Search titles or authors..."
          value={searchInput}
          onChange={onSearchInputChange}
          icon={Search}
        />
      </form>

      {/* Status Filter */}
      <FilterSelect
        value={statusFilter}
        onChange={(v) => onFilterChange('status', v)}
        options={STATUS_OPTIONS}
        placeholder="Status"
      />

      {/* Tier Filter */}
      <FilterSelect
        value={tierFilter}
        onChange={(v) => onFilterChange('tier', v)}
        options={TIER_OPTIONS}
        placeholder="Tier"
      />

      <FilterSelect
        value={activeLabel ?? labelFilter}
        onChange={(value) => onFilterChange('label', value)}
        options={[{ value: '', label: 'All Labels' }, ...labels.map((label) => ({ value: label, label }))]}
        placeholder="Label"
      />

      {/* Clear Filters */}
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={onClearFilters}>
          Clear
        </Button>
      )}
    </div>
  )
}
