import {
  DEFAULT_SHOP_PRIORITY,
  type AppTab,
  type BomRow,
  type CartSyncProgress,
  type CartSyncReport,
  type ShopId,
  type ShopLoginStatus
} from '../../shared/types'
import { formatVnd, SHOP_META } from '../utils'

interface CartSummaryPanelProps {
  rows: BomRow[]
  loginStatus: ShopLoginStatus
  clearExistingCart: boolean
  isSyncing: boolean
  progress: CartSyncProgress | null
  lastReport: CartSyncReport | null
  onToggleClearExisting: (checked: boolean) => void
  onSyncCarts: (shops?: ShopId[]) => void
  onSwitchTab: (tab: AppTab) => void
  onDismissReport: () => void
}

export function CartSummaryPanel({
  rows,
  loginStatus,
  clearExistingCart,
  isSyncing,
  progress,
  lastReport,
  onToggleClearExisting,
  onSyncCarts,
  onSwitchTab,
  onDismissReport
}: CartSummaryPanelProps) {
  const shopStats: Record<
    ShopId,
    { totalCount: number; readyCount: number; subtotalVnd: number }
  > = {
    thegioiic: { totalCount: 0, readyCount: 0, subtotalVnd: 0 },
    icdayroi: { totalCount: 0, readyCount: 0, subtotalVnd: 0 },
    tuyetnga: { totalCount: 0, readyCount: 0, subtotalVnd: 0 }
  }

  let needsConfirmCount = 0
  let unmatchedCount = 0
  let pendingCount = 0
  let grandTotalVnd = 0

  for (const row of rows) {
    if (row.matchStatus === 'needs_confirmation') needsConfirmCount += 1
    else if (row.matchStatus === 'unmatched') unmatchedCount += 1
    else if (row.matchStatus === 'pending') pendingCount += 1

    if (row.selectedProduct) {
      const shop = row.selectedProduct.shop
      const lineTotal = row.selectedProduct.priceVnd * row.orderQty
      shopStats[shop].totalCount += 1
      shopStats[shop].subtotalVnd += lineTotal
      grandTotalVnd += lineTotal
      if (row.matchStatus === 'exact' || row.confirmedByUser) {
        shopStats[shop].readyCount += 1
      }
    }
  }

  const totalAssigned =
    shopStats.thegioiic.totalCount +
    shopStats.icdayroi.totalCount +
    shopStats.tuyetnga.totalCount

  const reportSummary = lastReport
    ? {
        pushed: lastReport.results.filter((r) => r.status === 'pushed').length,
        skipped: lastReport.results.filter((r) => r.status === 'skipped_pushed').length,
        blocked: lastReport.results.filter((r) => r.status === 'blocked_unconfirmed').length,
        failed: lastReport.results.filter((r) => r.status === 'failed').length
      }
    : null

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.index / progress.total) * 100))
      : 0

  return (
    <aside className="cart-panel" aria-label="Tổng hợp giỏ hàng">
      <div className="cart-panel__header">
        <h2 className="cart-panel__title">Tổng hợp giỏ hàng</h2>
        <div className="cart-panel__grand-total tabular-nums">
          <span>Tạm tính</span>
          <strong>{formatVnd(grandTotalVnd)}</strong>
        </div>
      </div>

      <div className="cart-panel__shops">
        {DEFAULT_SHOP_PRIORITY.map((shop) => {
          const meta = SHOP_META[shop]
          const stat = shopStats[shop]
          const isLoggedIn = loginStatus[shop]

          return (
            <div key={shop} className={`shop-card shop-card--${shop}`}>
              <div className="shop-card__top">
                <div className="shop-card__name">
                  <span
                    className={`login-dot ${
                      isLoggedIn ? 'login-dot--online' : 'login-dot--offline'
                    }`}
                    title={isLoggedIn ? 'Đã đăng nhập' : 'Chưa đăng nhập'}
                  />
                  <span>{meta.fullName}</span>
                </div>
                <span className="shop-card__count tabular-nums">{stat.totalCount} mục</span>
              </div>

              <div className="shop-card__subtotal tabular-nums">
                {formatVnd(stat.subtotalVnd)}
              </div>

              <button
                type="button"
                className="btn btn--outline btn--sm btn--full"
                disabled={isSyncing || stat.totalCount === 0}
                onClick={() => onSyncCarts([shop])}
              >
                Đổ giỏ &amp; Mở thanh toán
              </button>
            </div>
          )
        })}
      </div>

      {(needsConfirmCount > 0 || unmatchedCount > 0 || pendingCount > 0) && (
        <div className="alert alert--warning" role="status">
          <div className="alert__title">Lưu ý trước khi đổ giỏ</div>
          <ul className="alert__list">
            {needsConfirmCount > 0 && (
              <li>
                <strong>{needsConfirmCount}</strong> dòng <em>Cần xác nhận</em> — bị chặn đổ giỏ
                cho đến khi bạn nhấn <strong>Xác nhận</strong> hoặc chọn sản phẩm.
              </li>
            )}
            {unmatchedCount > 0 && (
              <li>
                <strong>{unmatchedCount}</strong> dòng <em>Không tìm thấy</em> sản phẩm.
              </li>
            )}
            {pendingCount > 0 && (
              <li>
                <strong>{pendingCount}</strong> dòng <em>Chờ tìm</em>.
              </li>
            )}
          </ul>
        </div>
      )}

      <div className="cart-panel__controls">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={clearExistingCart}
            onChange={(e) => onToggleClearExisting(e.target.checked)}
            disabled={isSyncing}
          />
          <span>Xóa giỏ cũ trên web trước khi đổ</span>
        </label>

        <button
          type="button"
          className="btn btn--primary btn--lg btn--full"
          disabled={isSyncing || totalAssigned === 0}
          onClick={() => onSyncCarts()}
        >
          {isSyncing ? 'Đang đổ giỏ hàng...' : 'Đổ giỏ lên 3 web'}
        </button>
      </div>

      {isSyncing && progress && (
        <div className="sync-progress" role="status">
          <div className="sync-progress__top">
            <span>
              {SHOP_META[progress.shop].shortName}: {progress.status}
            </span>
            <span className="tabular-nums">
              {progress.index}/{progress.total}
            </span>
          </div>
          <div className="progress-bar">
            <div className="progress-bar__fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

      {lastReport && reportSummary && (
        <div className="sync-report" role="status">
          <div className="sync-report__header">
            <strong>Kết quả đổ giỏ</strong>
            <button
              type="button"
              className="btn btn--icon btn--xs"
              onClick={onDismissReport}
              aria-label="Đóng thông báo"
            >
              ✕
            </button>
          </div>

          <div className="sync-report__grid tabular-nums">
            <div className="sync-stat sync-stat--ok">
              <span>Đã đổ</span>
              <strong>{reportSummary.pushed}</strong>
            </div>
            <div className="sync-stat sync-stat--muted">
              <span>Bỏ qua</span>
              <strong>{reportSummary.skipped}</strong>
            </div>
            <div className="sync-stat sync-stat--warn">
              <span>Bị chặn</span>
              <strong>{reportSummary.blocked}</strong>
            </div>
            <div className="sync-stat sync-stat--err">
              <span>Lỗi</span>
              <strong>{reportSummary.failed}</strong>
            </div>
          </div>

          {lastReport.loginRequiredShops.length > 0 && (
            <div className="login-required-box">
              <div className="login-required-box__title">
                Cần đăng nhập trước khi đổ giỏ:
              </div>
              <div className="login-required-box__actions">
                {lastReport.loginRequiredShops.map((shop) => (
                  <button
                    key={shop}
                    type="button"
                    className="btn btn--warning btn--xs"
                    onClick={() => onSwitchTab(shop)}
                  >
                    Đăng nhập {SHOP_META[shop].shortName} →
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  )
}
