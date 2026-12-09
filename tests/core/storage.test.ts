import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_ENRICHMENT_SETTINGS, LocalStore } from '../../src/core/storage'
import type {
  BomRow,
  EnrichedSpec,
  EnrichmentSettings,
  LearnedMapping,
  ProductCandidate
} from '../../src/shared/types'

function makeCandidate(overrides: Partial<ProductCandidate> = {}): ProductCandidate {
  return {
    shop: 'thegioiic',
    productId: 'prod-1',
    title: 'Tu dan 0402 100nF 50V goi 100 con',
    url: 'https://www.thegioiic.com/products/tu-dan-0402-100nf',
    priceVnd: 5000,
    inStock: true,
    stockCount: 50,
    packSize: 100,
    ...overrides
  }
}

function makeRow(overrides: Partial<BomRow> = {}): BomRow {
  return {
    id: 'row-1',
    designator: 'C1, C2',
    rawName: '100nF 0402',
    value: '100nF',
    footprint: '0402',
    mpn: 'CL05B104KO5NNNC',
    query: '100nF 0402',
    bomQty: 20,
    packSize: 100,
    orderQty: 1,
    matchStatus: 'exact',
    selectedProduct: makeCandidate(),
    candidatesByShop: {
      thegioiic: [makeCandidate()]
    },
    pushStatus: 'unpushed',
    confirmedByUser: true,
    ...overrides
  }
}

describe('LocalStore', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bomapp-store-'))
  })

  afterEach(() => {
    vi.useRealTimers()
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('test_saves_and_loads_current_workspace', () => {
    const store = new LocalStore(tempDir)
    expect(store.loadWorkspace()).toEqual([])

    const rows: BomRow[] = [
      makeRow({ id: 'row-1', designator: 'C1' }),
      makeRow({
        id: 'row-2',
        designator: 'R1',
        rawName: '10k 0603',
        value: '10k',
        footprint: '0603',
        mpn: '',
        query: '10k 0603',
        bomQty: 5,
        packSize: 1,
        orderQty: 5,
        matchStatus: 'unmatched',
        selectedProduct: null,
        candidatesByShop: {},
        confirmedByUser: false
      })
    ]

    store.saveWorkspace(rows)

    const reloadedStore = new LocalStore(tempDir)
    expect(reloadedStore.loadWorkspace()).toEqual(rows)
  })

  it('test_saves_lists_updates_and_deletes_named_boms', () => {
    vi.useFakeTimers()
    const store = new LocalStore(tempDir)
    const rowsA = [makeRow({ id: 'row-a', designator: 'U1' })]
    const rowsB = [makeRow({ id: 'row-b', designator: 'C5' })]
    const rowsAUpdated = [makeRow({ id: 'row-a', designator: 'U1, U2', bomQty: 2 })]

    vi.setSystemTime(new Date('2026-12-09T10:00:00.000Z'))
    const savedA = store.saveBomProject('Power Board', rowsA)
    expect(savedA.id).toBeTruthy()
    expect(savedA.name).toBe('Power Board')
    expect(savedA.updatedAt).toBe('2026-12-09T10:00:00.000Z')
    expect(savedA.rows).toEqual(rowsA)

    vi.setSystemTime(new Date('2026-12-09T10:05:00.000Z'))
    const savedB = store.saveBomProject('Sensor Node', rowsB)
    expect(savedB.id).not.toBe(savedA.id)

    let list = new LocalStore(tempDir).listSavedBoms()
    expect(list.map((b) => b.id)).toEqual([savedB.id, savedA.id])

    vi.setSystemTime(new Date('2026-12-09T10:10:00.000Z'))
    const updatedA = store.saveBomProject('Power Board Rev2', rowsAUpdated, savedA.id)
    expect(updatedA.id).toBe(savedA.id)
    expect(updatedA.name).toBe('Power Board Rev2')
    expect(updatedA.updatedAt).toBe('2026-12-09T10:10:00.000Z')
    expect(updatedA.rows).toEqual(rowsAUpdated)

    list = new LocalStore(tempDir).listSavedBoms()
    expect(list.map((b) => b.id)).toEqual([savedA.id, savedB.id])
    expect(list[0].rows).toEqual(rowsAUpdated)

    store.deleteSavedBom(savedB.id)
    list = new LocalStore(tempDir).listSavedBoms()
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(savedA.id)
  })

  it('test_upserts_and_deletes_learned_mappings', () => {
    const store = new LocalStore(tempDir)
    expect(store.loadLearnedMappings()).toEqual({})

    const initial: LearnedMapping = {
      normalizedKey: '100nf|0402',
      shop: 'thegioiic',
      productId: 'tg-100nf-0402',
      title: 'Tu dan 0402 100nF',
      url: 'https://www.thegioiic.com/products/1',
      packSize: 100,
      updatedAt: '2026-12-09T10:00:00.000Z'
    }

    store.upsertLearnedMapping(initial)
    expect(new LocalStore(tempDir).loadLearnedMappings()).toEqual({
      '100nf|0402': initial
    })

    const updated: LearnedMapping = {
      ...initial,
      shop: 'icdayroi',
      productId: 'idr-100nf-0402',
      variantId: 'var-50',
      title: 'Tu SMD 0402 100nF 50V',
      url: 'https://icdayroi.com/products/2',
      packSize: 50,
      updatedAt: '2026-12-09T11:00:00.000Z'
    }

    store.upsertLearnedMapping(updated)
    expect(new LocalStore(tempDir).loadLearnedMappings()).toEqual({
      '100nf|0402': updated
    })

    store.deleteLearnedMapping('100nf|0402')
    expect(new LocalStore(tempDir).loadLearnedMappings()).toEqual({})
  })

  it('test_recovers_gracefully_from_corrupt_json_file', () => {
    fs.writeFileSync(path.join(tempDir, 'workspace.json'), '{invalid json', 'utf8')
    fs.writeFileSync(path.join(tempDir, 'saved-boms.json'), '{invalid json', 'utf8')
    fs.writeFileSync(path.join(tempDir, 'learned-mappings.json'), '{invalid json', 'utf8')

    const store = new LocalStore(tempDir)
    expect(() => store.loadWorkspace()).not.toThrow()
    expect(() => store.listSavedBoms()).not.toThrow()
    expect(() => store.loadLearnedMappings()).not.toThrow()

    expect(store.loadWorkspace()).toEqual([])
    expect(store.listSavedBoms()).toEqual([])
    expect(store.loadLearnedMappings()).toEqual({})
  })

  it('test_recovers_gracefully_from_unexpected_json_shapes_and_creates_nested_baseDir', () => {
    const nestedDir = path.join(tempDir, 'nested', 'storage')
    const store = new LocalStore(nestedDir)
    expect(fs.existsSync(nestedDir)).toBe(true)

    fs.writeFileSync(path.join(nestedDir, 'workspace.json'), '{"not":"an-array"}', 'utf8')
    fs.writeFileSync(path.join(nestedDir, 'saved-boms.json'), '"string"', 'utf8')
    fs.writeFileSync(path.join(nestedDir, 'learned-mappings.json'), '[1, 2, 3]', 'utf8')

    expect(store.loadWorkspace()).toEqual([])
    expect(store.listSavedBoms()).toEqual([])
    expect(store.loadLearnedMappings()).toEqual({})
  })

  it('test_saves_and_loads_enrichment_settings_with_defaults_and_corrupt_recovery', () => {
    const store = new LocalStore(tempDir)
    expect(DEFAULT_ENRICHMENT_SETTINGS).toEqual({
      enableWebLookup: true,
      geminiApiKey: ''
    })
    expect(store.loadEnrichmentSettings()).toEqual(DEFAULT_ENRICHMENT_SETTINGS)

    const updated: EnrichmentSettings = {
      enableWebLookup: false,
      geminiApiKey: 'test-key-123'
    }
    store.saveEnrichmentSettings(updated)
    expect(new LocalStore(tempDir).loadEnrichmentSettings()).toEqual(updated)

    fs.writeFileSync(path.join(tempDir, 'enrichment-settings.json'), '{invalid json', 'utf8')
    expect(() => store.loadEnrichmentSettings()).not.toThrow()
    expect(store.loadEnrichmentSettings()).toEqual(DEFAULT_ENRICHMENT_SETTINGS)

    fs.writeFileSync(
      path.join(tempDir, 'enrichment-settings.json'),
      JSON.stringify({ enableWebLookup: 'yes', geminiApiKey: 42 }),
      'utf8'
    )
    expect(store.loadEnrichmentSettings()).toEqual(DEFAULT_ENRICHMENT_SETTINGS)
  })

  it('test_upserts_and_clears_enrichment_cache', () => {
    const store = new LocalStore(tempDir)
    expect(store.loadEnrichmentCache()).toEqual({})

    const specA: EnrichedSpec = {
      componentType: 'capacitor',
      mounting: 'SMD',
      value: '100nF',
      voltage: '50V',
      packageName: '0402',
      shopQueries: ['tu dan 0402 100nf 50v', '100nf 0402'],
      source: 'offline',
      updatedAt: '2026-12-09T10:00:00.000Z'
    }
    const specB: EnrichedSpec = {
      componentType: 'ic',
      mounting: 'SMD',
      packageName: 'SOIC-8',
      shopQueries: ['ne555 soic-8'],
      source: 'web',
      updatedAt: '2026-12-09T10:05:00.000Z'
    }

    store.upsertEnrichmentCache('mpn:cl05b104ko5nnnc', specA)
    store.upsertEnrichmentCache('mpn:ne555dr', specB)
    expect(new LocalStore(tempDir).loadEnrichmentCache()).toEqual({
      'mpn:cl05b104ko5nnnc': specA,
      'mpn:ne555dr': specB
    })

    const specAUpdated: EnrichedSpec = {
      ...specA,
      source: 'gemini',
      updatedAt: '2026-12-09T10:10:00.000Z'
    }
    store.upsertEnrichmentCache('mpn:cl05b104ko5nnnc', specAUpdated)
    expect(new LocalStore(tempDir).loadEnrichmentCache()['mpn:cl05b104ko5nnnc']).toEqual(
      specAUpdated
    )

    store.clearEnrichmentCache()
    expect(new LocalStore(tempDir).loadEnrichmentCache()).toEqual({})

    fs.writeFileSync(path.join(tempDir, 'enrichment-cache.json'), '{broken', 'utf8')
    expect(store.loadEnrichmentCache()).toEqual({})

    fs.writeFileSync(path.join(tempDir, 'enrichment-cache.json'), '["bad-shape"]', 'utf8')
    expect(store.loadEnrichmentCache()).toEqual({})
  })
})
