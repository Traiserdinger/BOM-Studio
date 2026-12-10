import { useEffect, useState } from 'react'
import type { BomRow, EnrichedSpec } from '../../shared/types'
import {
  formatPackRule,
  formatVnd,
  MATCH_STATUS_LABEL,
  PUSH_STATUS_LABEL,
  SHOP_META
} from '../utils'
import { BomStatusStrip, type StatusFilter } from './BomStatusStrip'

const ENRICHMENT_SOURCE_LABEL: Record<EnrichedSpec['source'], string> = {
  offline: 'Offline',
  web: 'Web',
  gemini: 'Gemini'
}

function getSpecAttributeChips(spec: EnrichedSpec): string[] {
  const raw = [spec.mounting, spec.voltage, spec.dimensions, spec.packageName]
  const seen = new Set<string>()
  const chips: string[] = []
  for (const item of raw) {
    const clean = item?.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    chips.push(clean)
  }
  return chips
}

interface QtyInputProps {
  value: number
  disabled?: boolean
  ariaLabel: string
  onCommit: (nextValue: number) => void
}

function QtyInput({ value, disabled, ariaLabel, onCommit }: QtyInputProps) {
  const [draft, setDraft] = useState(() => String(value))
  const [isFocused, setIsFocused] = useState(false)

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value))
    }
  }, [value, isFocused])

  return (
    <input
      type="number"
      className="input input--table input--num tabular-nums"
      min={1}
      step={1}
      value={draft}
      disabled={disabled}
      onFocus={() => setIsFocused(true)}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        const trimmed = raw.trim()
        if (trimmed === '') return
        const parsed = Number.parseInt(trimmed, 10)
        if (Number.isFinite(parsed) && parsed >= 1) {
          onCommit(parsed)
        }
      }}
      onBlur={() => {
        setIsFocused(false)
        const trimmed = draft.trim()
        if (trimmed === '') {
          setDraft(String(value))
          return
        }
        const parsed = Number.parseInt(trimmed, 10)
        if (!Number.isFinite(parsed)) {
          setDraft(String(value))
          return
        }
        const clamped = Math.max(1, parsed)
        if (clamped !== value) {
          onCommit(clamped)
        }
        setDraft(String(clamped))
      }}
      aria-label={ariaLabel}
    />
  )
}

function BomTableSkeleton() {
  return (
    <div className="bom-table-wrapper bom-table-wrapper--loading" aria-busy="true">
      <span className="sr-only">Đang nạp bảng BOM…</span>
      {Array.from({ length: 6 }, (_, idx) => (
        <div key={idx} className="skeleton-row" aria-hidden="true">
          <span className="skeleton skeleton--xs" />
          <span className="skeleton skeleton--md" />
          <span className="skeleton skeleton--lg" />
          <span className="skeleton skeleton--xs" />
          <span className="skeleton skeleton--xl" />
          <span className="skeleton skeleton--sm" />
        </div>
      ))}
    </div>
  )
}

interface BomTableProps {
  rows: BomRow[]
  isLoading: boolean
  searchingRowIds: ReadonlySet<string>
  isTableLocked: boolean
  activeDrawerRowId: string | null
  onQueryChange: (rowId: string, query: string) => void
  onSearchRow: (rowId: string) => void
  onBomQtyChange: (rowId: string, bomQty: number) => void
  onOrderQtyChange: (rowId: string, orderQty: number) => void
  onConfirmRow: (rowId: string) => void
  onOpenDrawer: (rowId: string) => void
  onDeleteRow: (rowId: string) => void
  onImportFile: () => void
}

export function BomTable({
  rows,
  isLoading,
  searchingRowIds,
  isTableLocked,
  activeDrawerRowId,
  onQueryChange,
  onSearchRow,
  onBomQtyChange,
  onOrderQtyChange,
  onConfirmRow,
  onOpenDrawer,
  onDeleteRow,
  onImportFile
}: BomTableProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  if (isLoading) {
    return <BomTableSkeleton />
  }

  if (rows.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state__title">Bảng BOM đang trống</div>
        <p className="empty-state__desc">
          Nạp file BOM xuất từ OrCAD, Altium, KiCad hoặc EasyEDA (.xlsx, .xls, .csv, .bom), hoặc gõ
          nhanh một linh kiện vào ô phía trên, ví dụ <code>100nf 0402</code> hay{' '}
          <code>SMBJ15A</code>.
        </p>
        <button
          type="button"
          className="btn btn--primary empty-state__cta"
          disabled={isTableLocked}
          onClick={onImportFile}
        >
          Import BOM
        </button>
      </div>
    )
  }

  const visibleRows = rows
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => statusFilter === 'all' || row.matchStatus === statusFilter)

  return (
    <div className="bom-table-stack">
    <BomStatusStrip rows={rows} filter={statusFilter} onFilterChange={setStatusFilter} />
    <div className="bom-table-wrapper">
      <table className="bom-table">
        <thead>
          <tr>
            <th className="col-idx">#</th>
            <th className="col-input">Đầu vào BOM</th>
            <th className="col-query">Từ khóa tìm</th>
            <th className="col-num">SL BOM</th>
            <th className="col-pack">Quy cách</th>
            <th className="col-num">SL đặt</th>
            <th className="col-product">Shop &amp; Sản phẩm chọn</th>
            <th className="col-match">Trạng thái khớp</th>
            <th className="col-push">Giỏ web</th>
            <th className="col-del" aria-label="Xóa" />
          </tr>
        </thead>
        <tbody>
          {visibleRows.length === 0 && (
            <tr>
              <td colSpan={10} className="bom-table__filter-empty">
                Không còn dòng nào ở trạng thái <strong>
                  {statusFilter !== 'all' ? MATCH_STATUS_LABEL[statusFilter] : ''}
                </strong>
                .{' '}
                <button
                  type="button"
                  className="btn btn--outline btn--xs"
                  onClick={() => setStatusFilter('all')}
                >
                  Xem tất cả dòng
                </button>
              </td>
            </tr>
          )}
          {visibleRows.map(({ row, idx }) => {
            const isSearching = searchingRowIds.has(row.id)
            const isSelectedForDrawer = activeDrawerRowId === row.id
            const product = row.selectedProduct
            const lineTotal = product ? product.priceVnd * row.orderQty : 0
            const inputSubparts = [row.value, row.footprint, row.mpn]
              .map((part) => part.trim())
              .filter(Boolean)
            const specChips = row.enrichedSpec ? getSpecAttributeChips(row.enrichedSpec) : []

            return (
              <tr
                key={row.id}
                className={`bom-row ${isSelectedForDrawer ? 'bom-row--active' : ''} ${
                  row.matchStatus === 'needs_confirmation'
                    ? 'bom-row--warn'
                    : row.matchStatus === 'unmatched'
                      ? 'bom-row--error'
                      : ''
                }`}
              >
                <td className="col-idx tabular-nums">{idx + 1}</td>

                <td className="col-input">
                  <div className="bom-input-cell">
                    {row.designator && (
                      <span className="designator-pill" title={row.designator}>
                        {row.designator}
                      </span>
                    )}
                    <div className="bom-input-cell__name" title={row.rawName || row.query}>
                      {row.rawName || row.query}
                    </div>
                    {inputSubparts.length > 0 && (
                      <div className="bom-input-cell__meta">
                        {inputSubparts.join(' · ')}
                      </div>
                    )}
                    {row.enrichedSpec && (
                      <div
                        className="spec-chips"
                        title={`Thông số tra cứu (${ENRICHMENT_SOURCE_LABEL[row.enrichedSpec.source]})`}
                      >
                        {specChips.map((chip) => (
                          <span key={chip} className="spec-chip">
                            {chip}
                          </span>
                        ))}
                        <span
                          className={`spec-chip spec-chip--source spec-chip--source-${row.enrichedSpec.source}`}
                        >
                          {ENRICHMENT_SOURCE_LABEL[row.enrichedSpec.source]}
                        </span>
                      </div>
                    )}
                  </div>
                </td>

                <td className="col-query">
                  <div className="query-cell">
                    <input
                      type="text"
                      className="input input--table query-cell__input"
                      value={row.query}
                      title={row.query}
                      disabled={isTableLocked || isSearching}
                      onChange={(e) => onQueryChange(row.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isTableLocked && !isSearching) {
                          e.preventDefault()
                          onSearchRow(row.id)
                        }
                      }}
                      aria-label={`Từ khóa tìm dòng ${idx + 1}`}
                    />
                    <button
                      type="button"
                      className="btn btn--icon"
                      onClick={() => {
                        if (!isSearching) onSearchRow(row.id)
                      }}
                      disabled={isTableLocked || (!isSearching && !row.query.trim())}
                      aria-busy={isSearching}
                      title={isSearching ? 'Đang tìm dòng này' : 'Tìm lại dòng này'}
                      aria-label={isSearching ? `Đang tìm dòng ${idx + 1}` : `Tìm lại dòng ${idx + 1}`}
                    >
                      {isSearching ? <span className="spinner" aria-hidden="true" /> : 'Tìm'}
                    </button>
                  </div>
                </td>

                <td className="col-num">
                  <QtyInput
                    value={row.bomQty}
                    disabled={isTableLocked || isSearching}
                    ariaLabel={`SL BOM dòng ${idx + 1}`}
                    onCommit={(val) => onBomQtyChange(row.id, val)}
                  />
                </td>

                <td className="col-pack tabular-nums">
                  <span
                    className="pack-label"
                    title={
                      product?.minOrderQty || product?.orderStep
                        ? `Tối thiểu ${product.minOrderQty ?? 1}, bội số tăng ${product.orderStep ?? 1}`
                        : row.packSize > 1
                          ? `Bán theo gói ${row.packSize} cái`
                          : 'Bán lẻ từng cái'
                    }
                  >
                    {formatPackRule(row.packSize, product?.minOrderQty, product?.orderStep)}
                  </span>
                </td>

                <td className="col-num">
                  <QtyInput
                    value={row.orderQty}
                    disabled={isTableLocked || isSearching}
                    ariaLabel={`SL đặt dòng ${idx + 1}`}
                    onCommit={(val) => onOrderQtyChange(row.id, val)}
                  />
                </td>

                <td className="col-product">
                  {product ? (
                    <div
                      className={`product-cell ${
                        isTableLocked ? 'product-cell--disabled' : 'product-cell--clickable'
                      } ${isSearching ? 'product-cell--busy' : ''}`}
                      aria-label={`Chọn hoặc so sánh sản phẩm cho dòng ${idx + 1}`}
                      onClick={() => {
                        if (!isTableLocked) onOpenDrawer(row.id)
                      }}
                      role="button"
                      tabIndex={isTableLocked ? -1 : 0}
                      aria-disabled={isTableLocked}
                      onKeyDown={(e) => {
                        if (!isTableLocked && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault()
                          onOpenDrawer(row.id)
                        }
                      }}
                    >
                      <div className="product-cell__header">
                        <span className={`shop-badge shop-badge--${product.shop}`}>
                          {SHOP_META[product.shop].shortName}
                        </span>
                        <span
                          className={`stock-tag ${
                            product.inStock ? 'stock-tag--in' : 'stock-tag--out'
                          }`}
                        >
                          {product.inStock
                            ? product.stockCount !== null
                              ? `Còn ${product.stockCount}`
                              : 'Còn hàng'
                            : 'Hết hàng'}
                        </span>
                        <span className="product-cell__price tabular-nums">
                          {formatVnd(product.priceVnd)}
                        </span>
                      </div>
                      <div className="product-cell__title" title={product.title}>
                        {product.title}
                      </div>
                      <div className="product-cell__footer">
                        <span className="product-cell__subtotal tabular-nums">
                          Thành tiền: <strong>{formatVnd(lineTotal)}</strong>
                        </span>
                        <span className="product-cell__action">Chọn / So sánh</span>
                      </div>
                    </div>
                  ) : isSearching ? (
                    <div className="product-cell product-cell--skeleton" aria-hidden="true">
                      <span className="skeleton skeleton--sm" />
                      <span className="skeleton skeleton--xl" />
                      <span className="skeleton skeleton--md" />
                    </div>
                  ) : (
                    <div className="product-cell product-cell--empty">
                      <span className="text-muted">Chưa chọn sản phẩm</span>
                      <button
                        type="button"
                        className="btn btn--outline btn--xs"
                        disabled={isTableLocked}
                        onClick={() => onOpenDrawer(row.id)}
                      >
                        Chọn / So sánh
                      </button>
                    </div>
                  )}
                </td>

                <td className="col-match">
                  <div className="status-cell">
                    {isSearching ? (
                      <span className="badge badge--match-searching">
                        <span className="spinner spinner--sm" aria-hidden="true" />
                        Đang tìm…
                      </span>
                    ) : (
                      <span className={`badge badge--match-${row.matchStatus}`}>
                        {MATCH_STATUS_LABEL[row.matchStatus]}
                      </span>
                    )}
                    {row.matchStatus === 'needs_confirmation' && product && (
                      <button
                        type="button"
                        className="btn btn--confirm btn--xs"
                        disabled={isTableLocked}
                        onClick={() => onConfirmRow(row.id)}
                        title="Xác nhận đúng sản phẩm này và lưu vào Mapping đã học"
                      >
                        Xác nhận
                      </button>
                    )}
                  </div>
                </td>

                <td className="col-push">
                  <div className="status-cell" title={row.pushError || undefined}>
                    <span className={`badge badge--push-${row.pushStatus}`}>
                      {PUSH_STATUS_LABEL[row.pushStatus]}
                    </span>
                    {row.pushStatus === 'failed' && row.pushError && (
                      <span className="push-error-text" title={row.pushError}>
                        {row.pushError}
                      </span>
                    )}
                  </div>
                </td>

                <td className="col-del">
                  <button
                    type="button"
                    className="btn btn--delete"
                    disabled={isTableLocked}
                    onClick={() => onDeleteRow(row.id)}
                    title="Xóa dòng này"
                    aria-label={`Xóa dòng ${idx + 1}`}
                  >
                    ×
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    </div>
  )
}
