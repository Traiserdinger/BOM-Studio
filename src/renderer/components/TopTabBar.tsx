import { DEFAULT_SHOP_PRIORITY, type AppTab, type BomRow, type ShopId, type ShopLoginStatus } from '../../shared/types'
import { SHOP_META } from '../utils'
import { BusyLabel } from './BusyLabel'

/** Brand glyph: a chip seen from above with ENIG-plated pins, in the admin site's style. */
function BrandGlyph() {
  return (
    <svg className="brand-glyph" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="7" fill="var(--color-solder-fill)" />
      <rect x="9" y="9" width="14" height="14" rx="2" fill="#1b2420" />
      <circle cx="12" cy="12" r="1.1" fill="#3a4743" />
      <g fill="var(--color-enig)">
        <rect x="5" y="11" width="3" height="2" rx=".5" />
        <rect x="5" y="15" width="3" height="2" rx=".5" />
        <rect x="5" y="19" width="3" height="2" rx=".5" />
        <rect x="24" y="11" width="3" height="2" rx=".5" />
        <rect x="24" y="15" width="3" height="2" rx=".5" />
        <rect x="24" y="19" width="3" height="2" rx=".5" />
      </g>
    </svg>
  )
}

interface TopTabBarProps {
  activeTab: AppTab
  rows: BomRow[]
  loginStatus: ShopLoginStatus
  isCheckingLogins: boolean
  theme: 'light' | 'dark'
  onSwitchTab: (tab: AppTab) => void
  onCheckLogins: () => void
  onToggleTheme: () => void
}

export function TopTabBar({
  activeTab,
  rows,
  loginStatus,
  isCheckingLogins,
  theme,
  onSwitchTab,
  onCheckLogins,
  onToggleTheme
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
        <BrandGlyph />
        <span className="brand-name">BOM Studio</span>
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
              {count > 0 && <span className="top-tab__count">{count}</span>}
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
          className="btn btn--ghost btn--sm theme-toggle"
          onClick={onToggleTheme}
          aria-pressed={theme === 'dark'}
          title={
            theme === 'dark'
              ? 'Chuyển sang giao diện Sáng'
              : 'Chuyển sang giao diện Tối (Bàn làm việc tắt đèn)'
          }
        >
          {theme === 'dark' ? (
            <svg
              className="theme-toggle__icon"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
            </svg>
          ) : (
            <svg
              className="theme-toggle__icon"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          )}
          <span>{theme === 'dark' ? 'Sáng' : 'Tối'}</span>
        </button>

        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            if (!isCheckingLogins) onCheckLogins()
          }}
          aria-busy={isCheckingLogins}
          title="Kiểm tra trạng thái đăng nhập trên cả 3 trang"
        >
          <BusyLabel
            busy={isCheckingLogins}
            idle="Kiểm tra đăng nhập"
            busyText="Đang kiểm tra…"
          />
        </button>
      </div>
    </header>
  )
}
