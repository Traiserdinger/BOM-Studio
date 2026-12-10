import {
  DEFAULT_SHOP_PRIORITY,
  type AppTab,
  type BomRow,
  type CartSyncProgress,
  type CartSyncReport,
  type MatchStatus,
  type ShopId,
  type ShopLoginStatus
} from '../../shared/types'
import { formatVnd, isRowReadyToPush, passesPushGate, SHOP_META, SYNC_PROGRESS_LABEL } from '../utils'
import { BusyLabel } from './BusyLabel'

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
  onFilterStatus: (status: MatchStatus) => void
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
  onDismissReport,
  onFilterStatus
}: CartSummaryPanelProps) {
  const shopStats: Record<
    ShopId,
    {
      totalCount: number
      readyCount: number
      pushedCount: number
      blockedCount: number
      subtotalVnd: number
    }
  > = {
    thegioiic: { totalCount: 0, readyCount: 0, pushedCount: 0, blockedCount: 0, subtotalVnd: 0 },
    icdayroi: { totalCount: 0, readyCount: 0, pushedCount: 0, blockedCount: 0, subtotalVnd: 0 },
    tuyetnga: { totalCount: 0, readyCount: 0, pushedCount: 0, blockedCount: 0, subtotalVnd: 0 }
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
      if (!passesPushGate(row)) {
        shopStats[shop].blockedCount += 1
      } else if (isRowReadyToPush(row, { clearExistingCart })) {
        shopStats[shop].readyCount += 1
      } else {
        shopStats[shop].pushedCount += 1
      }
    }
  }

  const totalPushed =
    shopStats.thegioiic.pushedCount +
    shopStats.icdayroi.pushedCount +
    shopStats.tuyetnga.pushedCount

  const totalReady =
    shopStats.thegioiic.readyCount +
    shopStats.icdayroi.readyCount +
    shopStats.tuyetnga.readyCount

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

  // Rows that will not reach the cart yet; each one filters the table when clicked.
  const notices: { status: MatchStatus; tone: 'warn' | 'error' | 'muted'; text: string }[] = []
  if (needsConfirmCount > 0) {
    notices.push({ status: 'needs_confirmation', tone: 'warn', text: `${needsConfirmCount} cần xác nhận` })
  }
  if (unmatchedCount > 0) {
    notices.push({ status: 'unmatched', tone: 'error', text: `${unmatchedCount} không tìm thấy` })
  }
  if (pendingCount > 0) {
    notices.push({ status: 'pending', tone: 'muted', text: `${pendingCount} chờ tìm` })
  }

  return (
    <aside className="cart-panel" aria-label="Tổng hợp giỏ hàng">
      <div className="cart-panel__scroll">
        <header className="cart-panel__header">
          <h2 className="cart-panel__title">Giỏ hàng</h2>
          <div className="cart-panel__grand-total tabular-nums">{formatVnd(grandTotalVnd)}</div>
          <div className="cart-panel__summary tabular-nums">
            <span>{totalReady} dòng sẵn sàng</span>
            {notices.map((n) => (
              <button
                key={n.status}
                type="button"
                className={`summary-link summary-link--${n.tone}`}
                onClick={() => onFilterStatus(n.status)}
                title="Lọc bảng theo trạng thái này"
              >
                <span className="status-dot" aria-hidden="true" />
                {n.text}
              </button>
            ))}
          </div>
        </header>

        <ul className="shop-list">
          {DEFAULT_SHOP_PRIORITY.map((shop) => {
            const meta = SHOP_META[shop]
            const stat = shopStats[shop]
            const isLoggedIn = loginStatus[shop]
            const parts: string[] = []
            if (stat.readyCount > 0) parts.push(`${stat.readyCount} chờ đổ`)
            if (stat.pushedCount > 0) parts.push(`${stat.pushedCount} đã đổ`)

            return (
              <li key={shop} className={`shop-row ${stat.totalCount === 0 ? 'shop-row--empty' : ''}`}>
                <div className="shop-row__top">
                  <span
                    className={`login-dot ${isLoggedIn ? 'login-dot--online' : 'login-dot--offline'}`}
                    title={isLoggedIn ? 'Đã đăng nhập' : 'Chưa đăng nhập'}
                    aria-label={isLoggedIn ? 'Đã đăng nhập' : 'Chưa đăng nhập'}
                  />
                  <span className="shop-row__name">{meta.fullName}</span>
                  <span className="shop-row__subtotal tabular-nums">
                    {stat.totalCount === 0 ? '—' : formatVnd(stat.subtotalVnd)}
                  </span>
                </div>
                <div className="shop-row__meta tabular-nums">
                  {stat.totalCount === 0 ? (
                    <span>Chưa có dòng nào</span>
                  ) : (
                    <>
                      <span>{parts.length > 0 ? parts.join(', ') : `${stat.totalCount} dòng`}</span>
                      {stat.blockedCount > 0 && (
                        <span className="shop-row__blocked">{stat.blockedCount} chờ xác nhận</span>
                      )}
                    </>
                  )}
                  {stat.readyCount > 0 && (
                    <button
                      type="button"
                      className="link-btn"
                      disabled={isSyncing}
                      onClick={() => onSyncCarts([shop])}
                      title={`Đổ ${stat.readyCount} dòng vào giỏ ${meta.fullName} rồi mở trang giỏ hàng`}
                    >
                      Đổ &amp; mở giỏ
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {isSyncing && progress && (
          <div className="sync-progress" role="status">
            <div className="sync-progress__top">
              <span>
                {SHOP_META[progress.shop].shortName}:{' '}
                {SYNC_PROGRESS_LABEL[progress.status] ?? progress.status}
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
              <span>Kết quả đổ giỏ</span>
              <button
                type="button"
                className="icon-btn"
                onClick={onDismissReport}
                aria-label="Đóng kết quả đổ giỏ"
              >
                ✕
              </button>
            </div>
            <dl className="sync-report__grid tabular-nums">
              <div className="sync-stat sync-stat--ok">
                <dt>Đã đổ</dt>
                <dd>{reportSummary.pushed}</dd>
              </div>
              <div className="sync-stat">
                <dt>Bỏ qua</dt>
                <dd>{reportSummary.skipped}</dd>
              </div>
              <div className="sync-stat sync-stat--warn">
                <dt>Bị chặn</dt>
                <dd>{reportSummary.blocked}</dd>
              </div>
              <div className="sync-stat sync-stat--err">
                <dt>Lỗi</dt>
                <dd>{reportSummary.failed}</dd>
              </div>
            </dl>

            {lastReport.loginRequiredShops.length > 0 && (
              <div className="login-required">
                <span>Cần đăng nhập trước khi đổ giỏ:</span>
                {lastReport.loginRequiredShops.map((shop) => (
                  <button
                    key={shop}
                    type="button"
                    className="link-btn"
                    onClick={() => onSwitchTab(shop)}
                  >
                    Mở {SHOP_META[shop].shortName} để đăng nhập
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="cart-panel__footer">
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
          disabled={!isSyncing && totalReady === 0}
          aria-busy={isSyncing}
          onClick={() => {
            if (!isSyncing) onSyncCarts()
          }}
        >
          <BusyLabel
            busy={isSyncing}
            idle={
              totalReady > 0
                ? `Đổ ${totalReady} dòng lên giỏ web`
                : totalPushed > 0
                  ? 'Không còn dòng mới để đổ'
                  : 'Chưa có dòng sẵn sàng'
            }
            busyText="Đang đổ giỏ hàng…"
          />
        </button>
        <p className="cart-panel__note">
          App chỉ thêm vào giỏ. Bạn tự kiểm tra phí ship và đặt hàng trên từng web.
        </p>
      </footer>
    </aside>
  )
}
