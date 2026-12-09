import { DEFAULT_SHOP_PRIORITY, type AppTab, type BomRow, type ShopId, type ShopLoginStatus } from '../../shared/types'
import { SHOP_META } from '../utils'

interface TopTabBarProps {
  activeTab: AppTab
  rows: BomRow[]
  loginStatus: ShopLoginStatus
  isCheckingLogins: boolean
  onSwitchTab: (tab: AppTab) => void
  onCheckLogins: () => void
}

export function TopTabBar({
  activeTab,
  rows,
  loginStatus,
  isCheckingLogins,
  onSwitchTab,
  onCheckLogins
}: TopTabBarProps) {
  const countsByShop: Record<ShopId, number> = {
    thegioiic: 0,
    icdayroi: 0,
    tuyetnga: 0
  }

  for (const row of rows) {
    if (row.selectedProduct) {
      countsByShop[row.selectedProduct.shop] += 1
    }
  }

  return (
    <header className="top-tab-bar" role="banner">
      <div className="top-tab-bar__brand">
        <span className="brand-mark">BOM</span>
        <span className="brand-name">BOMApp</span>
      </div>

      <nav className="top-tab-bar__tabs" role="tablist" aria-label="Điều hướng chính">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bom'}
          className={`top-tab ${activeTab === 'bom' ? 'top-tab--active' : ''}`}
          onClick={() => onSwitchTab('bom')}
        >
          <span>Soạn BOM</span>
          {rows.length > 0 && <span className="top-tab__count">{rows.length}</span>}
        </button>

        {DEFAULT_SHOP_PRIORITY.map((shop) => {
          const meta = SHOP_META[shop]
          const isLoggedIn = loginStatus[shop]
          const count = countsByShop[shop]

          return (
            <button
              key={shop}
              type="button"
              role="tab"
              aria-selected={activeTab === shop}
              className={`top-tab top-tab--shop ${activeTab === shop ? 'top-tab--active' : ''}`}
              onClick={() => onSwitchTab(shop)}
              title={`${meta.fullName} — ${isLoggedIn ? 'Đã đăng nhập' : 'Chưa đăng nhập'}`}
            >
              <span>{meta.shortName}</span>
              <span className="top-tab__count">({count})</span>
              <span
                className={`login-dot ${isLoggedIn ? 'login-dot--online' : 'login-dot--offline'}`}
                aria-label={isLoggedIn ? 'Đã đăng nhập' : 'Chưa đăng nhập'}
              />
            </button>
          )
        })}
      </nav>

      <div className="top-tab-bar__actions">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={onCheckLogins}
          disabled={isCheckingLogins}
          title="Kiểm tra trạng thái đăng nhập trên cả 3 trang"
        >
          {isCheckingLogins ? 'Đang kiểm tra...' : 'Kiểm tra đăng nhập'}
        </button>
      </div>
    </header>
  )
}
