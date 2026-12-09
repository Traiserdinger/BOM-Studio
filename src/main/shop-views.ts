import { BrowserWindow, WebContentsView } from 'electron'
import { getShopAdapter } from '../adapters/index'
import type { CartActionContext } from '../adapters/types'
import {
  DEFAULT_SHOP_PRIORITY,
  type AppTab,
  type ShopId,
  type ShopLoginStatus
} from '../shared/types'

const SHOP_PARTITION = 'persist:shops'
const DEFAULT_HEADER_HEIGHT_PX = 48
const NAVIGATE_TIMEOUT_MS = 30_000

function navigateWebContents(
  wc: Electron.WebContents,
  url: string,
  timeoutMs = NAVIGATE_TIMEOUT_MS
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false

    const cleanup = (): void => {
      clearTimeout(timer)
      wc.removeListener('did-finish-load', onFinish)
      wc.removeListener('did-fail-load', onFail)
    }

    const onFinish = (): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve()
    }

    const onFail = (
      _event: Electron.Event,
      errorCode: number,
      errorDescription: string,
      validatedURL: string,
      isMainFrame: boolean
    ): void => {
      // Ignore subframe failures and ERR_ABORTED (-3) caused by redirects
      if (!isMainFrame || errorCode === -3 || settled) return
      settled = true
      cleanup()
      reject(
        new Error(
          `Failed to load ${validatedURL || url}: ${errorDescription} (${errorCode})`
        )
      )
    }

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error(`Timed out loading ${url}`))
    }, timeoutMs)

    wc.on('did-finish-load', onFinish)
    wc.on('did-fail-load', onFail)

    wc.loadURL(url).catch((err: unknown) => {
      if (settled) return
      const errObj = err as { code?: string; errno?: number } | null
      if (errObj?.code === 'ERR_ABORTED' || errObj?.errno === -3) {
        return
      }
      settled = true
      cleanup()
      reject(err instanceof Error ? err : new Error(String(err)))
    })
  })
}

export class ShopViewManager {
  private win: BrowserWindow | null = null
  private headerHeightPx = DEFAULT_HEADER_HEIGHT_PX
  private activeTab: AppTab = 'bom'
  private readonly views = new Map<ShopId, WebContentsView>()
  private readonly initialLoads = new Map<ShopId, Promise<void>>()
  private readonly onResize = (): void => {
    this.updateActiveViewBounds()
  }

  attachToWindow(win: BrowserWindow, headerHeightPx = DEFAULT_HEADER_HEIGHT_PX): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.removeListener('resize', this.onResize)
    }
    this.win = win
    this.headerHeightPx = headerHeightPx
    this.win.on('resize', this.onResize)
    this.applyActiveTab()
  }

  setActiveTab(tab: AppTab): void {
    this.activeTab = tab
    this.applyActiveTab()
  }

  getActiveTab(): AppTab {
    return this.activeTab
  }

  async getContext(shop: ShopId): Promise<CartActionContext> {
    const view = this.ensureView(shop)
    const wc = view.webContents

    const pendingLoad = this.initialLoads.get(shop)
    if (pendingLoad) {
      try {
        await pendingLoad
      } catch {
        // Ignore initial load error; callers/adapters can retry navigation via ctx.navigate
      }
    }

    const currentUrl = wc.getURL()
    if (!currentUrl || currentUrl === 'about:blank') {
      const adapter = getShopAdapter(shop)
      await navigateWebContents(wc, adapter.baseUrl)
    }

    return {
      executeJs: <T>(script: string): Promise<T> =>
        wc.executeJavaScript(script, true) as Promise<T>,
      navigate: (url: string): Promise<void> => navigateWebContents(wc, url),
      getUrl: (): string => wc.getURL()
    }
  }

  async checkAllLoginStatuses(): Promise<ShopLoginStatus> {
    const status: ShopLoginStatus = {
      thegioiic: false,
      icdayroi: false,
      tuyetnga: false
    }

    await Promise.all(
      DEFAULT_SHOP_PRIORITY.map(async (shop) => {
        try {
          const adapter = getShopAdapter(shop)
          const ctx = await this.getContext(shop)
          status[shop] = await adapter.checkLogin(ctx)
        } catch {
          status[shop] = false
        }
      })
    )

    return status
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.removeListener('resize', this.onResize)
      for (const view of this.views.values()) {
        if (this.win.contentView.children.includes(view)) {
          this.win.contentView.removeChildView(view)
        }
      }
    }

    for (const view of this.views.values()) {
      if (!view.webContents.isDestroyed()) {
        view.webContents.close()
      }
    }

    this.views.clear()
    this.initialLoads.clear()
    this.win = null
    this.activeTab = 'bom'
  }

  private ensureView(shop: ShopId): WebContentsView {
    const existing = this.views.get(shop)
    if (existing && !existing.webContents.isDestroyed()) {
      return existing
    }

    const view = new WebContentsView({
      webPreferences: {
        partition: SHOP_PARTITION,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.views.set(shop, view)

    const adapter = getShopAdapter(shop)
    const initialLoad = navigateWebContents(view.webContents, adapter.baseUrl).finally(() => {
      if (this.initialLoads.get(shop) === initialLoad) {
        this.initialLoads.delete(shop)
      }
    })
    // Prevent unhandled rejection when view is created in background
    initialLoad.catch(() => undefined)
    this.initialLoads.set(shop, initialLoad)

    return view
  }

  private applyActiveTab(): void {
    if (!this.win || this.win.isDestroyed()) return

    if (this.activeTab === 'bom') {
      for (const view of this.views.values()) {
        if (this.win.contentView.children.includes(view)) {
          this.win.contentView.removeChildView(view)
        }
      }
      return
    }

    const activeView = this.ensureView(this.activeTab)

    for (const [shop, view] of this.views.entries()) {
      if (shop !== this.activeTab && this.win.contentView.children.includes(view)) {
        this.win.contentView.removeChildView(view)
      }
    }

    if (!this.win.contentView.children.includes(activeView)) {
      this.win.contentView.addChildView(activeView)
    }

    this.updateActiveViewBounds()
  }

  private updateActiveViewBounds(): void {
    if (!this.win || this.win.isDestroyed() || this.activeTab === 'bom') return

    const activeView = this.views.get(this.activeTab)
    if (!activeView || activeView.webContents.isDestroyed()) return

    const { width, height } = this.win.getContentBounds()
    activeView.setBounds({
      x: 0,
      y: this.headerHeightPx,
      width: Math.max(0, width),
      height: Math.max(0, height - this.headerHeightPx)
    })
  }
}
