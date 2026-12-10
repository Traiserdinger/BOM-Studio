import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildQueryPlan, calcOrderQty } from '../core/query-normalizer'
import type {
  AppTab,
  BomRow,
  CartSyncProgress,
  CartSyncReport,
  ColumnMapping,
  LearnedMapping,
  ProductCandidate,
  SavedBom,
  ShopId,
  ShopLoginStatus
} from '../shared/types'
import { BomTable } from './components/BomTable'
import type { StatusFilter } from './components/BomStatusStrip'
import { CandidateDrawer } from './components/CandidateDrawer'
import { CartSummaryPanel } from './components/CartSummaryPanel'
import { ColumnMappingModal } from './components/ColumnMappingModal'
import { HistoryAndMappingsModal } from './components/HistoryAndMappingsModal'
import { ToastStack, type ToastAction, type ToastItem, type ToastType } from './components/ToastStack'
import { Toolbar } from './components/Toolbar'
import { TopTabBar } from './components/TopTabBar'
import { createManualBomRow, SHOP_META } from './utils'

interface PendingMappingImport {
  fileName: string
  headers: string[]
  rawRows: Record<string, string>[]
  detectedMapping?: ColumnMapping
}

const MAX_TOASTS = 3

/**
 * Keep at most MAX_TOASTS. Evict plain notices first; errors (which never hide
 * themselves) and toasts carrying an action such as Undo are dropped last.
 */
function capToasts(list: ToastItem[]): ToastItem[] {
  const next = [...list]
  while (next.length > MAX_TOASTS) {
    let victim = next.findIndex((t) => t.type !== 'error' && !t.action)
    if (victim === -1) victim = next.findIndex((t) => t.type !== 'error')
    if (victim === -1) victim = 0
    next.splice(victim, 1)
  }
  return next
}

const INITIAL_LOGIN_STATUS: ShopLoginStatus = {
  thegioiic: false,
  icdayroi: false,
  tuyetnga: false
}

function reconcileMatchedRow(existing: BomRow, matched: BomRow): BomRow {
  const changedWhilePushed =
    existing.pushStatus === 'pushed' &&
    (existing.selectedProduct?.shop !== matched.selectedProduct?.shop ||
      existing.selectedProduct?.productId !== matched.selectedProduct?.productId ||
      existing.selectedProduct?.variantId !== matched.selectedProduct?.variantId ||
      existing.orderQty !== matched.orderQty)

  return {
    ...matched,
    query: matched.query,
    enrichedSpec: matched.enrichedSpec ?? existing.enrichedSpec,
    pushStatus: changedWhilePushed ? 'modified' : existing.pushStatus
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
      return 'dark'
    }
    try {
      return localStorage.getItem('bomapp-theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [activeTab, setActiveTab] = useState<AppTab>('bom')
  const [rows, setRows] = useState<BomRow[]>([])
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(true)
  // Bumped whenever the table is replaced wholesale (import, open saved BOM, clear).
  // Resets table-local UI such as the status filter and voids stale Undo actions.
  const [tableGeneration, setTableGeneration] = useState(0)
  const tableGenerationRef = useRef(0)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [loginStatus, setLoginStatus] = useState<ShopLoginStatus>(INITIAL_LOGIN_STATUS)
  const [isCheckingLogins, setIsCheckingLogins] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isApplyingMapping, setIsApplyingMapping] = useState(false)
  const [isSearchingAll, setIsSearchingAll] = useState(false)
  const [searchingRowIds, setSearchingRowIds] = useState<Set<string>>(() => new Set())
  const [drawerRowId, setDrawerRowId] = useState<string | null>(null)
  const [pendingMapping, setPendingMapping] = useState<PendingMappingImport | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [clearExistingCart, setClearExistingCart] = useState(false)
  const [isSyncingCarts, setIsSyncingCarts] = useState(false)
  const [cartProgress, setCartProgress] = useState<CartSyncProgress | null>(null)
  const [lastSyncReport, setLastSyncReport] = useState<CartSyncReport | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const workspaceLoadedRef = useRef(false)
  const latestRowsRef = useRef<BomRow[]>(rows)
  const pendingSaveTimerRef = useRef<number | null>(null)
  const toastIdRef = useRef(0)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('bomapp-theme', theme)
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [theme])

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  const showToast = useCallback(
    (type: ToastType, message: string, action?: ToastAction) => {
      toastIdRef.current += 1
      const next: ToastItem = { id: toastIdRef.current, type, message, action }
      setToasts((prev) => capToasts([...prev, next]))
    },
    []
  )

  const startNewTable = useCallback(() => {
    tableGenerationRef.current += 1
    setTableGeneration(tableGenerationRef.current)
    setStatusFilter('all')
    // Undo offers belong to the table that is going away.
    setToasts((prev) => prev.filter((t) => !t.action))
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const handleCheckLogins = useCallback(async () => {
    setIsCheckingLogins(true)
    try {
      const status = await window.bomApi.checkLogins()
      setLoginStatus(status)
    } catch {
      // Keep previous login status on transient error
    } finally {
      setIsCheckingLogins(false)
    }
  }, [])

  // Initial load: workspace, login statuses, cart progress subscription
  useEffect(() => {
    let cancelled = false

    const init = async (): Promise<void> => {
      try {
        const savedRows = await window.bomApi.loadWorkspace()
        if (!cancelled) {
          setRows(savedRows)
          workspaceLoadedRef.current = true
        }
      } catch {
        if (!cancelled) {
          workspaceLoadedRef.current = true
        }
      } finally {
        if (!cancelled) setIsWorkspaceLoading(false)
      }
      if (!cancelled) {
        void handleCheckLogins()
      }
    }

    void init()

    const unsubscribe = window.bomApi.onCartSyncProgress((progress) => {
      setCartProgress(progress)
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [handleCheckLogins])

  useEffect(() => {
    latestRowsRef.current = rows
  }, [rows])

  // An emptied table (rows deleted one by one) must not keep hiding the next rows.
  useEffect(() => {
    if (rows.length === 0) setStatusFilter('all')
  }, [rows.length])

  // Debounced workspace auto-save
  useEffect(() => {
    if (!workspaceLoadedRef.current) return
    const timer = window.setTimeout(() => {
      pendingSaveTimerRef.current = null
      void window.bomApi.saveWorkspace(latestRowsRef.current).catch(() => undefined)
    }, 400)
    pendingSaveTimerRef.current = timer
    return () => {
      window.clearTimeout(timer)
      if (pendingSaveTimerRef.current === timer) {
        pendingSaveTimerRef.current = null
      }
    }
  }, [rows])

  // Flush pending debounced auto-save immediately on window close
  useEffect(() => {
    const handleBeforeUnload = (): void => {
      if (!workspaceLoadedRef.current) return
      if (pendingSaveTimerRef.current !== null) {
        window.clearTimeout(pendingSaveTimerRef.current)
        pendingSaveTimerRef.current = null
        void window.bomApi.saveWorkspace(latestRowsRef.current).catch(() => undefined)
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [])

  const handleSwitchTab = useCallback(async (tab: AppTab) => {
    setActiveTab(tab)
    try {
      await window.bomApi.switchTab(tab)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể chuyển tab')
    }
  }, [showToast])

  const saveLearnedMappingForRow = useCallback(
    async (row: BomRow, candidate: ProductCandidate) => {
      try {
        const plan = buildQueryPlan(row)
        const mapping: LearnedMapping = {
          normalizedKey: plan.normalizedKey,
          shop: candidate.shop,
          productId: candidate.productId,
          variantId: candidate.variantId,
          title: candidate.title,
          url: candidate.url,
          packSize: candidate.packSize,
          updatedAt: new Date().toISOString()
        }
        await window.bomApi.upsertLearnedMapping(mapping)
      } catch {
        // Non-blocking: selection still applies even if persistence fails
      }
    },
    []
  )

  const runSearchSingleRow = useCallback(
    async (targetRow: BomRow) => {
      setSearchingRowIds((prev) => {
        const next = new Set(prev)
        next.add(targetRow.id)
        return next
      })
      try {
        const matched = await window.bomApi.searchRow(targetRow)
        setRows((prev) =>
          prev.map((r) => (r.id === targetRow.id ? reconcileMatchedRow(r, matched) : r))
        )
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Tìm kiếm linh kiện thất bại')
      } finally {
        setSearchingRowIds((prev) => {
          const next = new Set(prev)
          next.delete(targetRow.id)
          return next
        })
      }
    },
    [showToast]
  )

  const handleImportFile = useCallback(async () => {
    setIsImporting(true)
    try {
      const result = await window.bomApi.importFile()
      if (result.canceled) return
      if (result.error) {
        showToast('error', `Lỗi đọc file BOM: ${result.error}`)
        return
      }
      if (result.needsManualMapping && result.headers && result.rawRows) {
        setPendingMapping({
          fileName: result.fileName ?? 'BOM',
          headers: result.headers,
          rawRows: result.rawRows,
          detectedMapping: result.detectedMapping
        })
        return
      }
      const importedRows = result.rows ?? []
      startNewTable()
      setRows(importedRows)
      setDrawerRowId(null)
      setLastSyncReport(null)
      showToast(
        'success',
        `Đã nhập ${importedRows.length} dòng từ ${result.fileName ?? 'file BOM'}`
      )
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể mở file BOM')
    } finally {
      setIsImporting(false)
    }
  }, [showToast, startNewTable])

  const handleConfirmColumnMapping = useCallback(
    async (mapping: ColumnMapping) => {
      if (!pendingMapping) return
      setIsApplyingMapping(true)
      try {
        const parsedRows = await window.bomApi.parseWithMapping(
          pendingMapping.rawRows,
          mapping
        )
        startNewTable()
        setRows(parsedRows)
        setDrawerRowId(null)
        setLastSyncReport(null)
        setPendingMapping(null)
        showToast(
          'success',
          `Đã nhập ${parsedRows.length} dòng từ ${pendingMapping.fileName}`
        )
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Lỗi phân tích cột BOM')
      } finally {
        setIsApplyingMapping(false)
      }
    },
    [pendingMapping, showToast, startNewTable]
  )

  const handleCancelColumnMapping = useCallback(() => {
    // Once parsing has started the result will replace the table; do not pretend to cancel.
    if (isApplyingMapping) return
    setPendingMapping(null)
  }, [isApplyingMapping])

  const handleQuickAdd = useCallback(
    (query: string, qty: number) => {
      const newRow = createManualBomRow(query, qty)
      setRows((prev) => [...prev, newRow])
      // A filter would hide the new pending row and the add would look like it failed.
      setStatusFilter('all')
      void runSearchSingleRow(newRow)
    },
    [runSearchSingleRow]
  )

  const runSearchAllRows = useCallback(
    async (targetRows: BomRow[]) => {
      if (targetRows.length === 0) return
      setIsSearchingAll(true)
      setDrawerRowId(null)
      try {
        const updated = await window.bomApi.searchAll(targetRows)
        const matchedById = new Map(updated.map((r) => [r.id, r]))
        setRows((prev) =>
          prev.map((existing) => {
            const matched = matchedById.get(existing.id)
            return matched ? reconcileMatchedRow(existing, matched) : existing
          })
        )
        const exactCount = updated.filter((r) => r.matchStatus === 'exact').length
        const confirmCount = updated.filter(
          (r) => r.matchStatus === 'needs_confirmation'
        ).length
        showToast(
          'info',
          `Tìm xong ${updated.length} dòng: ${exactCount} khớp chắc chắn, ${confirmCount} cần xác nhận`
        )
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Tìm kiếm toàn bộ BOM thất bại')
      } finally {
        setIsSearchingAll(false)
      }
    },
    [showToast]
  )

  const handleSearchAll = useCallback(() => {
    void runSearchAllRows(rows)
  }, [rows, runSearchAllRows])

  const handleSearchRowById = useCallback(
    (rowId: string) => {
      const target = rows.find((r) => r.id === rowId)
      if (!target) return
      void runSearchSingleRow(target)
    },
    [rows, runSearchSingleRow]
  )

  const handleQueryChange = useCallback((rowId: string, query: string) => {
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, query } : r)))
  }, [])

  const handleBomQtyChange = useCallback((rowId: string, bomQty: number) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r
        const nextOrderQty = calcOrderQty(
          bomQty,
          r.packSize,
          r.selectedProduct?.minOrderQty,
          r.selectedProduct?.orderStep
        )
        const nextPushStatus =
          r.pushStatus === 'pushed' && nextOrderQty !== r.orderQty
            ? 'modified'
            : r.pushStatus
        return {
          ...r,
          bomQty,
          orderQty: nextOrderQty,
          pushStatus: nextPushStatus
        }
      })
    )
  }, [])

  const handleOrderQtyChange = useCallback((rowId: string, orderQty: number) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r
        const nextPushStatus =
          r.pushStatus === 'pushed' && orderQty !== r.orderQty ? 'modified' : r.pushStatus
        return {
          ...r,
          orderQty,
          pushStatus: nextPushStatus
        }
      })
    )
  }, [])

  const handleConfirmRow = useCallback(
    (rowId: string) => {
      const target = rows.find((r) => r.id === rowId)
      if (!target || !target.selectedProduct) return
      const candidate = target.selectedProduct
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? {
                ...r,
                confirmedByUser: true,
                matchStatus: 'exact'
              }
            : r
        )
      )
      void saveLearnedMappingForRow(target, candidate)
    },
    [rows, saveLearnedMappingForRow]
  )

  const handleDeleteRow = useCallback(
    (rowId: string) => {
      const index = rows.findIndex((r) => r.id === rowId)
      if (index === -1) return
      const removed = rows[index]
      setRows((prev) => prev.filter((r) => r.id !== rowId))
      setDrawerRowId((prev) => (prev === rowId ? null : prev))
      const label = removed.designator || removed.rawName || removed.query
      const generation = tableGenerationRef.current
      showToast('info', `Đã xóa dòng ${index + 1}${label ? ` (${label})` : ''}.`, {
        label: 'Hoàn tác',
        onAction: () => {
          if (tableGenerationRef.current !== generation) return
          setRows((prev) => {
            if (prev.some((r) => r.id === removed.id)) return prev
            const next = [...prev]
            next.splice(Math.min(index, next.length), 0, removed)
            return next
          })
        }
      })
    },
    [rows, showToast]
  )

  const handleClearAll = useCallback(() => {
    if (rows.length === 0) return
    const snapshot = rows
    const reportSnapshot = lastSyncReport
    startNewTable()
    const generation = tableGenerationRef.current
    setRows([])
    setDrawerRowId(null)
    setLastSyncReport(null)
    showToast('info', `Đã xóa ${snapshot.length} dòng khỏi bảng BOM.`, {
      label: 'Hoàn tác',
      onAction: () => {
        // A different BOM replaced the table since: never merge two BOMs.
        if (tableGenerationRef.current !== generation) return
        setRows((prev) => {
          const restoredIds = new Set(snapshot.map((r) => r.id))
          return [...snapshot, ...prev.filter((r) => !restoredIds.has(r.id))]
        })
        setLastSyncReport((prev) => prev ?? reportSnapshot)
      }
    })
  }, [rows, lastSyncReport, showToast, startNewTable])

  const handleSearchShopCandidates = useCallback(
    async (rowId: string, shop: ShopId, query: string) => {
      const results = await window.bomApi.searchShopCandidates(query, shop)
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? {
                ...r,
                candidatesByShop: {
                  ...r.candidatesByShop,
                  [shop]: results
                }
              }
            : r
        )
      )
    },
    []
  )

  const handleSelectCandidate = useCallback(
    (rowId: string, candidate: ProductCandidate) => {
      const target = rows.find((r) => r.id === rowId)
      if (!target) return

      const nextPackSize = Math.max(1, candidate.packSize)
      const nextOrderQty = calcOrderQty(
        target.bomQty,
        nextPackSize,
        candidate.minOrderQty,
        candidate.orderStep
      )
      const nextPushStatus = target.pushStatus === 'pushed' ? 'modified' : 'unpushed'

      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? {
                ...r,
                selectedProduct: candidate,
                packSize: nextPackSize,
                orderQty: nextOrderQty,
                confirmedByUser: true,
                matchStatus: 'exact',
                pushStatus: nextPushStatus,
                pushError: undefined
              }
            : r
        )
      )

      void saveLearnedMappingForRow(target, candidate)
    },
    [rows, saveLearnedMappingForRow]
  )

  const handleSyncCarts = useCallback(
    async (shops?: ShopId[]) => {
      setIsSyncingCarts(true)
      setDrawerRowId(null)
      setCartProgress(null)
      setLastSyncReport(null)
      try {
        const { updatedRows, report } = await window.bomApi.syncCarts(rows, {
          shops,
          clearExistingCart
        })
        // Merge by id: rows restored via Undo while the sync ran must survive it.
        const syncedById = new Map(updatedRows.map((r) => [r.id, r]))
        setRows((prev) => prev.map((r) => syncedById.get(r.id) ?? r))
        setLastSyncReport(report)

        // Update login indicator if any shop reported login required
        if (report.loginRequiredShops.length > 0) {
          setLoginStatus((prev) => {
            const next = { ...prev }
            for (const s of report.loginRequiredShops) {
              next[s] = false
            }
            return next
          })
        }

        // If user clicked a single shop's "Đổ giỏ & mở trang giỏ hàng" and it opened the cart page, switch to that tab
        if (
          shops &&
          shops.length === 1 &&
          report.openedCheckoutShops.includes(shops[0])
        ) {
          await handleSwitchTab(shops[0])
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Đổ giỏ hàng thất bại')
      } finally {
        setIsSyncingCarts(false)
        setCartProgress(null)
      }
    },
    [rows, clearExistingCart, handleSwitchTab, showToast]
  )

  const handleLoadSavedBom = useCallback(
    (bom: SavedBom, refreshPrices: boolean) => {
      const resetRows = bom.rows.map((row) => ({
        ...row,
        pushStatus: 'unpushed' as const,
        pushError: undefined
      }))
      startNewTable()
      setRows(resetRows)
      setIsHistoryOpen(false)
      setDrawerRowId(null)
      setLastSyncReport(null)
      showToast('success', `Đã mở BOM "${bom.name}" (${resetRows.length} mục)`)
      if (refreshPrices && resetRows.length > 0) {
        void runSearchAllRows(resetRows)
      }
    },
    [runSearchAllRows, showToast, startNewTable]
  )

  const drawerRow = useMemo(
    () => (drawerRowId ? rows.find((r) => r.id === drawerRowId) ?? null : null),
    [drawerRowId, rows]
  )

  return (
    <div className="app-shell">
      <TopTabBar
        activeTab={activeTab}
        rows={rows}
        loginStatus={loginStatus}
        isCheckingLogins={isCheckingLogins}
        theme={theme}
        onSwitchTab={(tab) => void handleSwitchTab(tab)}
        onCheckLogins={() => void handleCheckLogins()}
        onToggleTheme={handleToggleTheme}
      />

      {activeTab === 'bom' ? (
        <main className="workspace">
          <Toolbar
            rows={rows}
            isSearchingAll={isSearchingAll}
            isImporting={isImporting}
            isLocked={isSearchingAll || isSyncingCarts}
            onImportFile={() => void handleImportFile()}
            onSearchAll={handleSearchAll}
            onOpenHistory={() => setIsHistoryOpen(true)}
            onClearAll={handleClearAll}
          />

          <div className="workspace__body">
            <section className="workspace__table-pane" aria-label="Bảng BOM">
              <BomTable
                key={tableGeneration}
                rows={rows}
                isLoading={isWorkspaceLoading}
                searchingRowIds={searchingRowIds}
                isTableLocked={isSearchingAll || isSyncingCarts}
                activeDrawerRowId={drawerRowId}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                onQueryChange={handleQueryChange}
                onSearchRow={handleSearchRowById}
                onBomQtyChange={handleBomQtyChange}
                onOrderQtyChange={handleOrderQtyChange}
                onConfirmRow={handleConfirmRow}
                onOpenDrawer={(id) => setDrawerRowId(id)}
                onDeleteRow={handleDeleteRow}
                onImportFile={() => void handleImportFile()}
                onOpenHistory={() => setIsHistoryOpen(true)}
                onQuickAdd={handleQuickAdd}
              />
            </section>

            <CartSummaryPanel
              rows={rows}
              loginStatus={loginStatus}
              clearExistingCart={clearExistingCart}
              isSyncing={isSyncingCarts}
              progress={cartProgress}
              lastReport={lastSyncReport}
              onToggleClearExisting={setClearExistingCart}
              onSyncCarts={(shops) => void handleSyncCarts(shops)}
              onSwitchTab={(tab) => void handleSwitchTab(tab)}
              onDismissReport={() => setLastSyncReport(null)}
              onFilterStatus={setStatusFilter}
            />
          </div>
        </main>
      ) : (
        <main className="shop-view-placeholder" aria-live="polite">
          <div className="shop-view-placeholder__card">
            <strong>{SHOP_META[activeTab].fullName}</strong>
            <p>
              Đang hiển thị trình duyệt nhúng cho <code>{SHOP_META[activeTab].domain}</code>.
              Bạn có thể đăng nhập hoặc kiểm tra giỏ hàng trực tiếp tại đây, sau đó nhấn{' '}
              <strong>Kiểm tra đăng nhập</strong> ở góc trên bên phải.
            </p>
          </div>
        </main>
      )}

      {activeTab === 'bom' && (
        <CandidateDrawer
          row={drawerRow}
          onClose={() => setDrawerRowId(null)}
          onSearchShop={handleSearchShopCandidates}
          onSelectCandidate={handleSelectCandidate}
        />
      )}

      {pendingMapping && (
        <ColumnMappingModal
          fileName={pendingMapping.fileName}
          headers={pendingMapping.headers}
          rawRows={pendingMapping.rawRows}
          initialMapping={pendingMapping.detectedMapping}
          isSubmitting={isApplyingMapping}
          onConfirm={(mapping) => void handleConfirmColumnMapping(mapping)}
          onCancel={handleCancelColumnMapping}
        />
      )}

      {activeTab === 'bom' && <ToastStack toasts={toasts} onDismiss={dismissToast} />}

      {isHistoryOpen && (
        <HistoryAndMappingsModal
          currentRows={rows}
          onClose={() => setIsHistoryOpen(false)}
          onLoadSavedBom={handleLoadSavedBom}
        />
      )}
    </div>
  )
}
