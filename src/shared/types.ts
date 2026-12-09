export type ShopId = 'thegioiic' | 'icdayroi' | 'tuyetnga'

export const DEFAULT_SHOP_PRIORITY: readonly ShopId[] = [
  'thegioiic',
  'icdayroi',
  'tuyetnga'
] as const

export type AppTab = 'bom' | ShopId

export type MatchStatus = 'pending' | 'exact' | 'needs_confirmation' | 'unmatched'

export type PushStatus = 'unpushed' | 'pushed' | 'modified' | 'failed'

export interface ProductCandidate {
  shop: ShopId
  productId: string
  variantId?: string
  title: string
  url: string
  priceVnd: number
  inStock: boolean
  stockCount: number | null
  packSize: number
  minOrderQty?: number
  orderStep?: number
  imageUrl?: string
}

export interface EnrichedSpec {
  componentType?: string
  mounting?: 'SMD' | 'THT'
  value?: string
  voltage?: string
  dimensions?: string
  packageName?: string
  shopQueries: string[]
  source: 'offline' | 'web' | 'gemini'
  updatedAt: string
}

export interface EnrichmentSettings {
  enableWebLookup: boolean
  geminiApiKey: string
}

export interface BomRow {
  id: string
  designator: string
  rawName: string
  value: string
  footprint: string
  mpn: string
  query: string
  bomQty: number
  packSize: number
  orderQty: number
  matchStatus: MatchStatus
  selectedProduct: ProductCandidate | null
  candidatesByShop: Partial<Record<ShopId, ProductCandidate[]>>
  pushStatus: PushStatus
  pushError?: string
  confirmedByUser: boolean
  enrichedSpec?: EnrichedSpec
}

export interface ColumnMapping {
  nameCol?: string
  valueCol?: string
  footprintCol?: string
  mpnCol?: string
  qtyCol?: string
  designatorCol?: string
}

export interface LearnedMapping {
  normalizedKey: string
  shop: ShopId
  productId: string
  variantId?: string
  title: string
  url: string
  packSize: number
  updatedAt: string
}

export interface SavedBom {
  id: string
  name: string
  updatedAt: string
  rows: BomRow[]
}

export type ShopLoginStatus = Record<ShopId, boolean>

export interface CartSyncOptions {
  shops?: ShopId[]
  clearExistingCart: boolean
}

export interface CartSyncRowResult {
  rowId: string
  shop: ShopId
  status: 'pushed' | 'skipped_pushed' | 'blocked_unconfirmed' | 'failed'
  error?: string
}

export interface CartSyncReport {
  results: CartSyncRowResult[]
  loginRequiredShops: ShopId[]
  openedCheckoutShops: ShopId[]
}

export interface CartSyncProgress {
  shop: ShopId
  rowId: string
  index: number
  total: number
  status: string
}

export interface ImportBomResult {
  canceled: boolean
  fileName?: string
  headers?: string[]
  rawRows?: Record<string, string>[]
  detectedMapping?: ColumnMapping
  needsManualMapping?: boolean
  rows?: BomRow[]
  error?: string
}

export interface BomApi {
  importFile(): Promise<ImportBomResult>
  parseWithMapping(rawRows: Record<string, string>[], mapping: ColumnMapping): Promise<BomRow[]>
  searchAll(rows: BomRow[]): Promise<BomRow[]>
  searchRow(row: BomRow): Promise<BomRow>
  searchShopCandidates(query: string, shop: ShopId): Promise<ProductCandidate[]>
  loadWorkspace(): Promise<BomRow[]>
  saveWorkspace(rows: BomRow[]): Promise<void>
  listSavedBoms(): Promise<SavedBom[]>
  saveBomProject(name: string, rows: BomRow[], id?: string): Promise<SavedBom>
  deleteSavedBom(id: string): Promise<void>
  loadLearnedMappings(): Promise<Record<string, LearnedMapping>>
  upsertLearnedMapping(mapping: LearnedMapping): Promise<void>
  deleteLearnedMapping(normalizedKey: string): Promise<void>
  getEnrichmentSettings(): Promise<EnrichmentSettings>
  saveEnrichmentSettings(settings: EnrichmentSettings): Promise<EnrichmentSettings>
  clearEnrichmentCache(): Promise<void>
  switchTab(tab: AppTab): Promise<void>
  checkLogins(): Promise<ShopLoginStatus>
  syncCarts(
    rows: BomRow[],
    options: CartSyncOptions
  ): Promise<{ updatedRows: BomRow[]; report: CartSyncReport }>
  onCartSyncProgress(listener: (progress: CartSyncProgress) => void): () => void
}

declare global {
  interface Window {
    bomApi: BomApi
  }
}
