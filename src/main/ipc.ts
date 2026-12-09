import fs from 'node:fs/promises'
import path from 'node:path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { getShopAdapter } from '../adapters/index'
import { buildBomRows, parseBomBuffer } from '../core/bom-parser'
import { matchBomRow } from '../core/matcher'
import { ShopRateLimiter } from '../core/rate-limiter'
import { enrichBomRowSpec } from '../core/spec-enricher'
import { LocalStore } from '../core/storage'
import type {
  AppTab,
  BomRow,
  CartSyncOptions,
  CartSyncProgress,
  CartSyncReport,
  ColumnMapping,
  EnrichmentSettings,
  ImportBomResult,
  LearnedMapping,
  ProductCandidate,
  SavedBom,
  ShopId,
  ShopLoginStatus
} from '../shared/types'
import { syncCartsToShops } from './cart-sync'
import { ShopViewManager } from './shop-views'

export interface IpcDependencies {
  getWindow: () => BrowserWindow | null
  store: LocalStore
  rateLimiter: ShopRateLimiter
  shopViews: ShopViewManager
}

function registerHandle<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (...args: TArgs) => Promise<TResult> | TResult
): void {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, (_event, ...args) => handler(...(args as TArgs)))
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const { getWindow, store, rateLimiter, shopViews } = deps

  const searchWithFallback = async (
    shop: ShopId,
    query: string
  ): Promise<ProductCandidate[]> => {
    try {
      return await rateLimiter.run(shop, (signal) =>
        getShopAdapter(shop).search(query, signal)
      )
    } catch {
      return []
    }
  }

  registerHandle<[], ImportBomResult>('bom:importFile', async () => {
    const win = getWindow()
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Import BOM File',
      properties: ['openFile'],
      filters: [
        { name: 'BOM Files', extensions: ['bom', 'csv', 'tsv', 'xlsx', 'xls', 'txt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    }
    const selection = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (selection.canceled || selection.filePaths.length === 0) {
      return { canceled: true }
    }

    const filePath = selection.filePaths[0]
    const fileName = path.basename(filePath)

    try {
      const buffer = await fs.readFile(filePath)
      const parsed = parseBomBuffer(buffer, fileName)
      const rows = parsed.needsManualMapping
        ? undefined
        : buildBomRows(parsed.rawRows, parsed.detectedMapping)

      return {
        canceled: false,
        fileName,
        headers: parsed.headers,
        rawRows: parsed.rawRows,
        detectedMapping: parsed.detectedMapping,
        needsManualMapping: parsed.needsManualMapping,
        rows
      }
    } catch (err) {
      return {
        canceled: false,
        fileName,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  registerHandle<[Record<string, string>[], ColumnMapping], BomRow[]>(
    'bom:parseWithMapping',
    (rawRows, mapping) => buildBomRows(rawRows, mapping)
  )

  const enrichRow = (row: BomRow) =>
    enrichBomRowSpec(row, {
      settings: store.loadEnrichmentSettings(),
      cache: store.loadEnrichmentCache(),
      saveCache: (key, spec) => store.upsertEnrichmentCache(key, spec)
    })

  registerHandle<[BomRow[]], BomRow[]>('bom:searchAll', async (rows) => {
    const learnedMappings = store.loadLearnedMappings()
    return Promise.all(
      rows.map((row) =>
        matchBomRow(row, {
          search: searchWithFallback,
          learnedMappings,
          enrich: enrichRow
        })
      )
    )
  })

  registerHandle<[BomRow], BomRow>('bom:searchRow', async (row) => {
    const learnedMappings = store.loadLearnedMappings()
    return matchBomRow(row, {
      search: searchWithFallback,
      learnedMappings,
      enrich: enrichRow
    })
  })

  registerHandle<[string, ShopId], ProductCandidate[]>(
    'bom:searchShopCandidates',
    async (query, shop) =>
      rateLimiter.run(shop, (signal) => getShopAdapter(shop).search(query, signal))
  )

  registerHandle<[], BomRow[]>('store:loadWorkspace', () => store.loadWorkspace())

  registerHandle<[BomRow[]], void>('store:saveWorkspace', (rows) => {
    store.saveWorkspace(rows)
  })

  registerHandle<[], SavedBom[]>('store:listSavedBoms', () => store.listSavedBoms())

  registerHandle<[string, BomRow[], string?], SavedBom>(
    'store:saveBomProject',
    (name, rows, id) => store.saveBomProject(name, rows, id)
  )

  registerHandle<[string], void>('store:deleteSavedBom', (id) => {
    store.deleteSavedBom(id)
  })

  registerHandle<[], Record<string, LearnedMapping>>(
    'store:loadLearnedMappings',
    () => store.loadLearnedMappings()
  )

  registerHandle<[LearnedMapping], void>('store:upsertLearnedMapping', (mapping) => {
    store.upsertLearnedMapping(mapping)
  })

  registerHandle<[string], void>('store:deleteLearnedMapping', (normalizedKey) => {
    store.deleteLearnedMapping(normalizedKey)
  })

  registerHandle<[], EnrichmentSettings>('enrichment:getSettings', () =>
    store.loadEnrichmentSettings()
  )

  registerHandle<[EnrichmentSettings], EnrichmentSettings>(
    'enrichment:saveSettings',
    (settings) => {
      store.saveEnrichmentSettings(settings)
      return store.loadEnrichmentSettings()
    }
  )

  registerHandle<[], void>('enrichment:clearCache', () => {
    store.clearEnrichmentCache()
  })

  registerHandle<[AppTab], void>('shops:switchTab', (tab) => {
    shopViews.setActiveTab(tab)
  })

  registerHandle<[], ShopLoginStatus>('shops:checkLogins', () =>
    shopViews.checkAllLoginStatuses()
  )

  registerHandle<
    [BomRow[], CartSyncOptions],
    { updatedRows: BomRow[]; report: CartSyncReport }
  >('cart:sync', async (rows, options) => {
    const result = await syncCartsToShops(rows, options, {
      getAdapter: getShopAdapter,
      getContext: (shop) => shopViews.getContext(shop),
      onProgress: (progress: CartSyncProgress) => {
        const win = getWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send('cart:syncProgress', progress)
        }
      }
    })
    store.saveWorkspace(result.updatedRows)
    return result
  })
}
