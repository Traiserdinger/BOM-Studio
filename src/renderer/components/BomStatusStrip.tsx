import type { ReactNode } from 'react'
import type { BomRow, MatchStatus } from '../../shared/types'
import { MATCH_STATUS_LABEL } from '../utils'

export type StatusFilter = MatchStatus | 'all'

const STRIP_ORDER: MatchStatus[] = ['exact', 'needs_confirmation', 'unmatched', 'pending']

interface BomStatusStripProps {
  rows: BomRow[]
  filter: StatusFilter
  onFilterChange: (filter: StatusFilter) => void
  aside?: ReactNode
}

/** Text tabs that filter the table, with a hairline progress trace underneath. */
export function BomStatusStrip({ rows, filter, onFilterChange, aside }: BomStatusStripProps) {
  const counts: Record<MatchStatus, number> = {
    exact: 0,
    needs_confirmation: 0,
    unmatched: 0,
    pending: 0
  }
  for (const row of rows) counts[row.matchStatus] += 1
  const total = rows.length

  return (
    <section className="status-strip" aria-label="Tình trạng BOM">
      <div className="status-strip__row">
        <div className="status-strip__filters" role="group" aria-label="Lọc theo trạng thái khớp">
          <button
            type="button"
            className={`status-filter ${filter === 'all' ? 'status-filter--active' : ''}`}
            aria-pressed={filter === 'all'}
            onClick={() => onFilterChange('all')}
          >
            Tất cả <span className="status-filter__count tabular-nums">{total}</span>
          </button>
          {STRIP_ORDER.filter((status) => counts[status] > 0 || filter === status).map(
            (status) => (
              <button
                key={status}
                type="button"
                className={`status-filter status-filter--${status} ${
                  filter === status ? 'status-filter--active' : ''
                }`}
                aria-pressed={filter === status}
                onClick={() => onFilterChange(filter === status ? 'all' : status)}
              >
                <span className="status-dot" aria-hidden="true" />
                {MATCH_STATUS_LABEL[status]}
                <span className="status-filter__count tabular-nums">{counts[status]}</span>
              </button>
            )
          )}
        </div>
        {aside}
      </div>

      <div className="status-strip__bar" aria-hidden="true">
        {STRIP_ORDER.filter((status) => counts[status] > 0).map((status) => (
          <span
            key={status}
            className={`status-strip__seg status-strip__seg--${status} ${
              filter !== 'all' && filter !== status ? 'status-strip__seg--dim' : ''
            }`}
            style={{ flexGrow: counts[status] }}
          />
        ))}
      </div>
    </section>
  )
}
