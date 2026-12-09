import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AppTab,
  BomApi,
  BomRow,
  CartSyncOptions,
  CartSyncProgress,
  ColumnMapping,
  EnrichmentSettings,
  LearnedMapping,
  ShopId
} from '../shared/types'

const bomApi: BomApi = {
  importFile: () => ipcRenderer.invoke('bom:importFile'),
  parseWithMapping: (rawRows: Record<string, string>[], mapping: ColumnMapping) =>
    ipcRenderer.invoke('bom:parseWithMapping', rawRows, mapping),
  searchAll: (rows: BomRow[]) => ipcRenderer.invoke('bom:searchAll', rows),
  searchRow: (row: BomRow) => ipcRenderer.invoke('bom:searchRow', row),
  searchShopCandidates: (query: string, shop: ShopId) =>
    ipcRenderer.invoke('bom:searchShopCandidates', query, shop),
  loadWorkspace: () => ipcRenderer.invoke('store:loadWorkspace'),
  saveWorkspace: (rows: BomRow[]) => ipcRenderer.invoke('store:saveWorkspace', rows),
  listSavedBoms: () => ipcRenderer.invoke('store:listSavedBoms'),
  saveBomProject: (name: string, rows: BomRow[], id?: string) =>
    ipcRenderer.invoke('store:saveBomProject', name, rows, id),
  deleteSavedBom: (id: string) => ipcRenderer.invoke('store:deleteSavedBom', id),
  loadLearnedMappings: () => ipcRenderer.invoke('store:loadLearnedMappings'),
  upsertLearnedMapping: (mapping: LearnedMapping) =>
    ipcRenderer.invoke('store:upsertLearnedMapping', mapping),
  deleteLearnedMapping: (normalizedKey: string) =>
    ipcRenderer.invoke('store:deleteLearnedMapping', normalizedKey),
  getEnrichmentSettings: () => ipcRenderer.invoke('enrichment:getSettings'),
  saveEnrichmentSettings: (settings: EnrichmentSettings) =>
    ipcRenderer.invoke('enrichment:saveSettings', settings),
  clearEnrichmentCache: () => ipcRenderer.invoke('enrichment:clearCache'),
  switchTab: (tab: AppTab) => ipcRenderer.invoke('shops:switchTab', tab),
  checkLogins: () => ipcRenderer.invoke('shops:checkLogins'),
  syncCarts: (rows: BomRow[], options: CartSyncOptions) =>
    ipcRenderer.invoke('cart:sync', rows, options),
  onCartSyncProgress: (listener: (progress: CartSyncProgress) => void) => {
    const handler = (_event: IpcRendererEvent, progress: CartSyncProgress): void => {
      listener(progress)
    }
    ipcRenderer.on('cart:syncProgress', handler)
    return () => {
      ipcRenderer.removeListener('cart:syncProgress', handler)
    }
  }
}

contextBridge.exposeInMainWorld('bomApi', bomApi)
