import { useEffect, useRef, useState, type FormEvent } from 'react'
import { calcOrderQty } from '../../core/query-normalizer'
import {
  DEFAULT_SHOP_PRIORITY,
  type BomRow,
  type ProductCandidate,
  type ShopId
} from '../../shared/types'
import { useDialog } from '../hooks/useDialog'
import { formatPackRule, formatVnd, SHOP_META } from '../utils'
import { BusyLabel } from './BusyLabel'

interface CandidateDrawerProps {
  row: BomRow | null
  onClose: () => void
  onSearchShop: (rowId: string, shop: ShopId, query: string) => Promise<void>
  onSelectCandidate: (rowId: string, candidate: ProductCandidate) => void
}

export function CandidateDrawer({
  row,
  onClose,
  onSearchShop,
  onSelectCandidate
}: CandidateDrawerProps) {
  const [activeShop, setActiveShop] = useState<ShopId>('thegioiic')
  const [customQuery, setCustomQuery] = useState('')
  const [loadingShop, setLoadingShop] = useState<ShopId | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const drawerRef = useRef<HTMLElement>(null)
  useDialog(drawerRef, onClose, row !== null)

  useEffect(() => {
    if (!row) return
    setCustomQuery(row.query)
    setSearchError(null)
    if (row.selectedProduct) {
      setActiveShop(row.selectedProduct.shop)
    } else {
      const firstLoaded = DEFAULT_SHOP_PRIORITY.find(
        (shop) => (row.candidatesByShop[shop]?.length ?? 0) > 0
      )
      setActiveShop(firstLoaded ?? 'thegioiic')
    }
  }, [row?.id])

  if (!row) return null

  const candidates = row.candidatesByShop[activeShop]
  const isLoaded = candidates !== undefined
  const isLoading = loadingShop === activeShop

  const handleLoadShop = async (shop: ShopId, queryText: string): Promise<void> => {
    const trimmed = queryText.trim()
    if (!trimmed) return
    setLoadingShop(shop)
    setSearchError(null)
    try {
      await onSearchShop(row.id, shop, trimmed)
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Không thể tải kết quả tìm kiếm')
    } finally {
      setLoadingShop(null)
    }
  }

  const handleCustomSearch = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (isLoading) return
    void handleLoadShop(activeShop, customQuery)
  }

  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        ref={drawerRef}
        className="drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
      >
        <div className="drawer__header">
          <div>
            <h2 id="drawer-title" className="drawer__title">Chọn / So sánh sản phẩm</h2>
            <div className="drawer__subtitle">
              {row.designator && (
                <span className="designator-pill">{row.designator}</span>
              )}
              <span>{row.rawName || row.query}</span>
              <span className="drawer__qty tabular-nums">· SL BOM: {row.bomQty}</span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn--icon"
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <form className="drawer__search" onSubmit={handleCustomSearch}>
          <input
            type="text"
            className="input"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Từ khóa khác, VD: SMBJ, 100nf 0402"
            aria-label="Từ khóa tìm kiếm trên shop"
            data-autofocus
          />
          <button
            type="submit"
            className="btn btn--primary btn--sm"
            disabled={!isLoading && !customQuery.trim()}
            aria-busy={isLoading}
          >
            <BusyLabel
              busy={isLoading}
              idle={`Tìm trên ${SHOP_META[activeShop].shortName}`}
              busyText="Đang tìm…"
            />
          </button>
        </form>

        <div className="drawer__tabs" role="tablist">
          {DEFAULT_SHOP_PRIORITY.map((shop) => {
            const list = row.candidatesByShop[shop]
            const isSelectedShop = row.selectedProduct?.shop === shop
            return (
              <button
                key={shop}
                type="button"
                role="tab"
                aria-selected={activeShop === shop}
                className={`drawer-tab ${activeShop === shop ? 'drawer-tab--active' : ''}`}
                onClick={() => {
                  setActiveShop(shop)
                  setSearchError(null)
                }}
              >
                <span>{SHOP_META[shop].shortName}</span>
                <span className="drawer-tab__count">
                  {list !== undefined ? list.length : '–'}
                </span>
                {isSelectedShop && <span className="drawer-tab__selected-dot" title="Đang chọn" />}
              </button>
            )
          })}
        </div>

        <div className="drawer__body">
          {searchError && <div className="alert alert--error">{searchError}</div>}

          {!isLoaded ? (
            <div className="drawer__empty">
              <p>
                Chưa tải danh sách sản phẩm từ{' '}
                <strong>{SHOP_META[activeShop].fullName}</strong>.
              </p>
              <button
                type="button"
                className="btn btn--primary"
                disabled={!isLoading && !customQuery.trim()}
                aria-busy={isLoading}
                onClick={() => {
                  if (!isLoading) void handleLoadShop(activeShop, customQuery)
                }}
              >
                <BusyLabel
                  busy={isLoading}
                  idle={`Tải kết quả từ ${SHOP_META[activeShop].shortName}`}
                  busyText="Đang tải kết quả…"
                />
              </button>
            </div>
          ) : candidates.length === 0 ? (
            <div className="drawer__empty">
              <p>
                Không tìm thấy sản phẩm nào trên{' '}
                <strong>{SHOP_META[activeShop].fullName}</strong> với từ khóa{' '}
                <code>{customQuery}</code>.
              </p>
              <p className="text-muted">
                Thử rút gọn từ khóa ở ô phía trên (VD: bỏ đuôi mã hoặc tìm theo họ linh kiện).
              </p>
            </div>
          ) : (
            <div className="candidate-list">
              {candidates.map((candidate) => {
                const isSelected =
                  row.selectedProduct?.shop === candidate.shop &&
                  row.selectedProduct?.productId === candidate.productId &&
                  row.selectedProduct?.variantId === candidate.variantId
                const calcQty = calcOrderQty(
                  row.bomQty,
                  candidate.packSize,
                  candidate.minOrderQty,
                  candidate.orderStep
                )
                const subtotal = candidate.priceVnd * calcQty
                const enoughStock =
                  candidate.inStock &&
                  (candidate.stockCount === null || candidate.stockCount >= calcQty)

                return (
                  <div
                    key={`${candidate.shop}-${candidate.productId}-${candidate.variantId ?? ''}`}
                    className={`candidate-card ${isSelected ? 'candidate-card--selected' : ''}`}
                  >
                    <div className="candidate-card__top">
                      <div className="candidate-card__title">{candidate.title}</div>
                      <span
                        className={`stock-tag ${
                          enoughStock
                            ? 'stock-tag--in'
                            : candidate.inStock
                              ? 'stock-tag--low'
                              : 'stock-tag--out'
                        }`}
                      >
                        {!candidate.inStock
                          ? 'Hết hàng'
                          : candidate.stockCount !== null
                            ? `Kho: ${candidate.stockCount}`
                            : 'Còn hàng'}
                      </span>
                    </div>

                    <div className="candidate-card__meta tabular-nums">
                      <span>
                        Đơn giá: <strong>{formatVnd(candidate.priceVnd)}</strong>
                      </span>
                      <span>
                        Quy cách:{' '}
                        <strong>
                          {formatPackRule(
                            candidate.packSize,
                            candidate.minOrderQty,
                            candidate.orderStep,
                            '1 cái'
                          )}
                        </strong>
                      </span>
                      <span>
                        Đặt <strong>{calcQty}</strong> →{' '}
                        <strong className="text-primary">{formatVnd(subtotal)}</strong>
                      </span>
                    </div>

                    <div className="candidate-card__actions">
                      <span className="candidate-card__id" title={candidate.url}>
                        ID: {candidate.productId}
                      </span>
                      <button
                        type="button"
                        className={`btn btn--sm ${isSelected ? 'btn--secondary' : 'btn--primary'}`}
                        onClick={() => onSelectCandidate(row.id, candidate)}
                      >
                        {isSelected ? 'Đang chọn' : 'Chọn sản phẩm'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
