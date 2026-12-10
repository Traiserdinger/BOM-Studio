import { useEffect, useState, type ReactNode } from 'react'
import type { BomRow, EnrichedSpec } from '../../shared/types'
import {
  formatPackRule,
  formatVnd,
  MATCH_STATUS_LABEL,
  PUSH_STATUS_LABEL,
  SHOP_META
} from '../utils'
import { BomStatusStrip, type StatusFilter } from './BomStatusStrip'
import { QuickAdd } from './QuickAdd'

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
      className="cell-input cell-input--num tabular-nums"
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
  statusFilter: StatusFilter
  onStatusFilterChange: (filter: StatusFilter) => void
  onQueryChange: (rowId: string, query: string) => void
  onSearchRow: (rowId: string) => void
  onBomQtyChange: (rowId: string, bomQty: number) => void
  onOrderQtyChange: (rowId: string, orderQty: number) => void
  onConfirmRow: (rowId: string) => void
  onOpenDrawer: (rowId: string) => void
  onDeleteRow: (rowId: string) => void
  onImportFile: () => void
  onOpenHistory: () => void
  onQuickAdd: (query: string, qty: number) => void
}

const SEARCH_ICON: ReactNode = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
)

function stockWarning(row: BomRow): string | null {
  const product = row.selectedProduct
  if (!product) return null
  if (!product.inStock) return 'Hết hàng'
  if (product.stockCount !== null && product.stockCount < row.orderQty) {
    return `Chỉ còn ${product.stockCount}`
  }
  return null
}

export function BomTable({
  rows,
  isLoading,
  searchingRowIds,
  isTableLocked,
  activeDrawerRowId,
  statusFilter,
  onStatusFilterChange: setStatusFilter,
  onQueryChange,
  onSearchRow,
  onBomQtyChange,
  onOrderQtyChange,
  onConfirmRow,
  onOpenDrawer,
  onDeleteRow,
  onImportFile,
  onOpenHistory,
  onQuickAdd
}: BomTableProps) {
  if (isLoading) {
    return <BomTableSkeleton />
  }

  if (rows.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state__title">Bảng BOM đang trống</div>
        <p className="empty-state__desc">
          Nạp file BOM xuất từ OrCAD, Altium, KiCad hoặc EasyEDA (.xlsx, .xls, .csv, .bom), mở lại
          một BOM đã lưu, hoặc gõ nhanh từng linh kiện.
        </p>
        <div className="empty-state__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={isTableLocked}
            onClick={onImportFile}
          >
            Import BOM
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={isTableLocked}
            onClick={onOpenHistory}
          >
            Mở BOM đã lưu
          </button>
        </div>
        <QuickAdd isLocked={isTableLocked} onQuickAdd={onQuickAdd} />
      </div>
    )
  }

  const visibleRows = rows
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => statusFilter === 'all' || row.matchStatus === statusFilter)

  return (
    <div className="bom-table-stack">
      <BomStatusStrip
        rows={rows}
        filter={statusFilter}
        onFilterChange={setStatusFilter}
        aside={<QuickAdd isLocked={isTableLocked} onQuickAdd={onQuickAdd} />}
      />
      <div className="bom-table-wrapper">
        <table className="bom-table">
          <thead>
            <tr>
              <th className="col-idx">#</th>
              <th className="col-input">Linh kiện</th>
              <th className="col-query">Từ khóa tìm</th>
              <th className="col-qty">SL</th>
              <th className="col-product">Sản phẩm chọn</th>
              <th className="col-match">Trạng thái</th>
              <th className="col-del" aria-label="Xóa" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={7} className="bom-table__filter-empty">
                  Không còn dòng nào ở trạng thái{' '}
                  <strong>{statusFilter !== 'all' ? MATCH_STATUS_LABEL[statusFilter] : ''}</strong>.
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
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
              const stockNote = stockWarning(row)
              const hasPackRule = row.packSize > 1 || Boolean(product?.minOrderQty || product?.orderStep)

              return (
                <tr
                  key={row.id}
                  className={`bom-row bom-row--${row.matchStatus} ${
                    isSelectedForDrawer ? 'bom-row--active' : ''
                  }`}
                >
                  <td className="col-idx tabular-nums">{idx + 1}</td>

                  <td className="col-input">
                    <div className="bom-input-cell">
                      <div className="bom-input-cell__name" title={row.rawName || row.query}>
                        {row.rawName || row.query}
                      </div>
                      <div className="bom-input-cell__meta">
                        {row.designator && (
                          <span className="designator" title={row.designator}>
                            {row.designator}
                          </span>
                        )}
                        {inputSubparts.length > 0 && <span>{inputSubparts.join(', ')}</span>}
                      </div>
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
                        className="cell-input query-cell__input"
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
                        className="icon-btn"
                        onClick={() => {
                          if (!isSearching) onSearchRow(row.id)
                        }}
                        disabled={isTableLocked || (!isSearching && !row.query.trim())}
                        aria-busy={isSearching}
                        title={isSearching ? 'Đang tìm dòng này' : 'Tìm lại dòng này (Enter)'}
                        aria-label={isSearching ? `Đang tìm dòng ${idx + 1}` : `Tìm dòng ${idx + 1}`}
                      >
                        {isSearching ? <span className="spinner" aria-hidden="true" /> : SEARCH_ICON}
                      </button>
                    </div>
                  </td>

                  <td className="col-qty">
                    <div className="qty-cell">
                      <QtyInput
                        value={row.bomQty}
                        disabled={isTableLocked || isSearching}
                        ariaLabel={`SL BOM dòng ${idx + 1}`}
                        onCommit={(val) => onBomQtyChange(row.id, val)}
                      />
                      <div className="qty-cell__order">
                        <span className="qty-cell__label">đặt</span>
                        <QtyInput
                          value={row.orderQty}
                          disabled={isTableLocked || isSearching}
                          ariaLabel={`SL đặt dòng ${idx + 1}`}
                          onCommit={(val) => onOrderQtyChange(row.id, val)}
                        />
                        {hasPackRule && (
                          <span
                            className="pack-label"
                            title={
                              product?.minOrderQty || product?.orderStep
                                ? `Tối thiểu ${product.minOrderQty ?? 1}, bội số tăng ${product.orderStep ?? 1}`
                                : `Bán theo gói ${row.packSize} cái`
                            }
                          >
                            {formatPackRule(row.packSize, product?.minOrderQty, product?.orderStep)}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="col-product">
                    {product ? (
                      <div
                        className={`product-cell ${
                          isTableLocked ? 'product-cell--disabled' : 'product-cell--clickable'
                        } ${isSearching ? 'product-cell--busy' : ''}`}
                        aria-label={`Chọn / So sánh sản phẩm cho dòng ${idx + 1}: ${product.title}`}
                        title={`${product.title}\nBấm để chọn hoặc so sánh sản phẩm khác`}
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
                        <div className="product-cell__line">
                          <span className={`shop-name shop-name--${product.shop}`}>
                            {SHOP_META[product.shop].shortName}
                          </span>
                          <span className="product-cell__title">{product.title}</span>
                        </div>
                        <div className="product-cell__meta tabular-nums">
                          <span>
                            {formatVnd(product.priceVnd)} × {row.orderQty} ={' '}
                            <strong>{formatVnd(lineTotal)}</strong>
                          </span>
                          {stockNote ? (
                            <span className="stock-warn">{stockNote}</span>
                          ) : product.stockCount !== null ? (
                            <span>còn {product.stockCount.toLocaleString('vi-VN')}</span>
                          ) : null}
                        </div>
                      </div>
                    ) : isSearching ? (
                      <div className="product-cell product-cell--skeleton" aria-hidden="true">
                        <span className="skeleton skeleton--xl" />
                        <span className="skeleton skeleton--md" />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="product-pick"
                        disabled={isTableLocked}
                        onClick={() => onOpenDrawer(row.id)}
                      >
                        Chọn sản phẩm
                      </button>
                    )}
                  </td>

                  <td className="col-match">
                    <div className="status-cell">
                      {isSearching ? (
                        <span className="status-label status-label--searching">
                          <span className="spinner spinner--sm" aria-hidden="true" />
                          Đang tìm…
                        </span>
                      ) : (
                        <span className={`status-label status-label--${row.matchStatus}`}>
                          <span className="status-dot" aria-hidden="true" />
                          {MATCH_STATUS_LABEL[row.matchStatus]}
                        </span>
                      )}
                      {row.matchStatus === 'needs_confirmation' && product && (
                        <button
                          type="button"
                          className="btn btn--outline btn--xs btn--confirm"
                          disabled={isTableLocked}
                          onClick={() => onConfirmRow(row.id)}
                          title="Xác nhận đúng sản phẩm này và lưu vào Mapping đã học"
                        >
                          Xác nhận
                        </button>
                      )}
                      {row.pushStatus !== 'unpushed' && (
                        <span
                          className={`push-note push-note--${row.pushStatus}`}
                          title={row.pushError || undefined}
                        >
                          Giỏ web: {PUSH_STATUS_LABEL[row.pushStatus]}
                          {row.pushStatus === 'failed' && row.pushError ? `, ${row.pushError}` : ''}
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
                      title="Xóa dòng này (có thể hoàn tác)"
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
