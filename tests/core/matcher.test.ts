import { describe, expect, it, vi } from 'vitest'
import { evaluateCandidate, matchBomRow, type SearchFn } from '../../src/core/matcher'
import { buildQueryPlan } from '../../src/core/query-normalizer'
import type {
  BomRow,
  EnrichedSpec,
  LearnedMapping,
  ProductCandidate,
  ShopId
} from '../../src/shared/types'

function makeRow(overrides: Partial<BomRow> = {}): BomRow {
  return {
    id: 'row-1',
    designator: 'C1',
    rawName: '',
    value: '',
    footprint: '',
    mpn: '',
    query: '',
    bomQty: 10,
    packSize: 1,
    orderQty: 10,
    matchStatus: 'pending',
    selectedProduct: null,
    candidatesByShop: {},
    pushStatus: 'unpushed',
    confirmedByUser: false,
    ...overrides
  }
}

function makeCandidate(overrides: Partial<ProductCandidate> = {}): ProductCandidate {
  return {
    shop: 'thegioiic',
    productId: 'p-1',
    title: 'Sample product',
    url: 'https://example.com/p-1',
    priceVnd: 1000,
    inStock: true,
    stockCount: 100,
    packSize: 1,
    ...overrides
  }
}

describe('matcher', () => {
  it('test_prefers_thegioiic_and_stops_early_on_exact_match', async () => {
    const row = makeRow({
      value: '100nF',
      footprint: '0402',
      query: '100nF 0402',
      bomQty: 20
    })

    const tgCandidate = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-100nf',
      title: 'Tụ dán 0402 0.1uF gói 100 con',
      priceVnd: 5000,
      inStock: true,
      stockCount: 50,
      packSize: 100
    })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'thegioiic') return [tgCandidate]
      return []
    })

    const result = await matchBomRow(row, { search })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.productId).toBe('tg-100nf')
    expect(result.packSize).toBe(100)
    expect(result.orderQty).toBe(1)

    const calledShops = search.mock.calls.map(([shop]) => shop)
    expect(calledShops).toContain('thegioiic')
    expect(calledShops).not.toContain('icdayroi')
    expect(calledShops).not.toContain('tuyetnga')
  })

  it('test_falls_back_when_thegioiic_has_insufficient_stock', async () => {
    const row = makeRow({
      value: '100nF',
      footprint: '0402',
      query: '100nF 0402',
      bomQty: 50
    })

    const tgLowStock = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-low',
      title: 'Tụ dán 0402 100nF 50V',
      priceVnd: 300,
      inStock: true,
      stockCount: 12,
      packSize: 1
    })

    const icEnoughStock = makeCandidate({
      shop: 'icdayroi',
      productId: 'ic-ok',
      title: 'Tụ dán 0402 0.1uF X7R',
      priceVnd: 350,
      inStock: true,
      stockCount: 200,
      packSize: 1
    })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'thegioiic') return [tgLowStock]
      if (shop === 'icdayroi') return [icEnoughStock]
      return []
    })

    const result = await matchBomRow(row, { search })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.shop).toBe('icdayroi')
    expect(result.selectedProduct?.productId).toBe('ic-ok')
    expect(result.orderQty).toBe(50)
    expect(result.candidatesByShop.thegioiic).toHaveLength(1)
    expect(result.candidatesByShop.icdayroi).toHaveLength(1)
    expect(search.mock.calls.map(([s]) => s)).not.toContain('tuyetnga')
  })

  it('test_loose_match_on_thegioiic_does_not_stop_fallback', async () => {
    const row = makeRow({
      mpn: 'SMBJ15A',
      query: 'SMBJ15A',
      bomQty: 5
    })

    const tgLoose = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-smbj5',
      title: 'Diode TVS SMBJ5.0A 600W DO-214AA',
      priceVnd: 2000,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const icExact = makeCandidate({
      shop: 'icdayroi',
      productId: 'ic-smbj15a',
      title: 'Diode TVS SMBJ15A 15V 600W DO-214AA',
      priceVnd: 2500,
      inStock: true,
      stockCount: 40,
      packSize: 1
    })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'thegioiic') return [tgLoose]
      if (shop === 'icdayroi') return [icExact]
      return []
    })

    const result = await matchBomRow(row, { search })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.shop).toBe('icdayroi')
    expect(result.selectedProduct?.productId).toBe('ic-smbj15a')
  })

  it('test_only_loose_candidates_marks_needs_confirmation', async () => {
    const row = makeRow({
      mpn: 'SMBJ15A',
      query: 'SMBJ15A',
      bomQty: 5,
      confirmedByUser: true
    })

    const looseCandidate = (shop: ShopId, priceVnd: number) =>
      makeCandidate({
        shop,
        productId: `${shop}-smbj5`,
        title: 'Diode TVS SMBJ5.0A 600W',
        priceVnd,
        inStock: true,
        stockCount: 100,
        packSize: 1
      })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'thegioiic') return [looseCandidate('thegioiic', 3000)]
      if (shop === 'icdayroi') return [looseCandidate('icdayroi', 2000)]
      return [looseCandidate('tuyetnga', 2500)]
    })

    const result = await matchBomRow(row, { search })

    expect(result.matchStatus).toBe('needs_confirmation')
    expect(result.confirmedByUser).toBe(false)
    expect(result.selectedProduct).not.toBeNull()
    expect(result.selectedProduct?.title).toContain('SMBJ5.0A')
    expect(result.candidatesByShop.thegioiic?.length).toBe(1)
    expect(result.candidatesByShop.icdayroi?.length).toBe(1)
    expect(result.candidatesByShop.tuyetnga?.length).toBe(1)
  })

  it('test_learned_mapping_takes_priority_when_in_stock', async () => {
    const row = makeRow({
      value: '100nF',
      footprint: '0402',
      query: '100nF 0402',
      bomQty: 25
    })
    const plan = buildQueryPlan(row)

    const learned: LearnedMapping = {
      normalizedKey: plan.normalizedKey,
      shop: 'tuyetnga',
      productId: 'tn-learned-1',
      title: 'Tụ dán 0402 100nF Samsung gói 50 con',
      url: 'https://tuyetnga.vn/p/tn-learned-1',
      packSize: 50,
      updatedAt: '2026-12-09T00:00:00.000Z'
    }

    const tnCandidate = makeCandidate({
      shop: 'tuyetnga',
      productId: 'tn-learned-1',
      title: 'Tụ dán 0402 100nF Samsung gói 50 con',
      priceVnd: 8000,
      inStock: true,
      stockCount: 10,
      packSize: 50
    })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'tuyetnga') return [tnCandidate]
      return []
    })

    const result = await matchBomRow(row, {
      search,
      learnedMappings: { [plan.normalizedKey]: learned }
    })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.shop).toBe('tuyetnga')
    expect(result.selectedProduct?.productId).toBe('tn-learned-1')
    expect(result.packSize).toBe(50)
    expect(result.orderQty).toBe(1)

    const calledShops = search.mock.calls.map(([s]) => s)
    expect(calledShops).toEqual(['tuyetnga'])
  })

  it('test_unmatched_when_all_shops_return_empty', async () => {
    const row = makeRow({
      mpn: 'NONEXISTENT_PART_999',
      query: 'NONEXISTENT_PART_999',
      bomQty: 3
    })

    const search = vi.fn<SearchFn>(async () => [])

    const result = await matchBomRow(row, { search })

    expect(result.matchStatus).toBe('unmatched')
    expect(result.selectedProduct).toBeNull()
    expect(result.confirmedByUser).toBe(false)
    expect(result.candidatesByShop.thegioiic).toEqual([])
    expect(result.candidatesByShop.icdayroi).toEqual([])
    expect(result.candidatesByShop.tuyetnga).toEqual([])
  })

  it('evaluates passive, ic, and generic candidates with boundary safety', () => {
    const icPlan = buildQueryPlan({ mpn: 'SMBJ15A-TR' })
    expect(
      evaluateCandidate(
        icPlan,
        makeCandidate({ title: 'Diode TVS SMBJ15A 15V DO-214AA', stockCount: 10 }),
        5
      )
    ).toEqual({ confidence: 'exact', sufficientStock: true, orderQty: 5 })

    expect(
      evaluateCandidate(
        icPlan,
        makeCandidate({ title: 'Diode TVS SMBJ15CA 15V DO-214AA', stockCount: 10 }),
        5
      ).confidence
    ).toBe('loose')

    expect(
      evaluateCandidate(
        icPlan,
        makeCandidate({ title: 'Tụ dán 0402 100nF', stockCount: 10 }),
        5
      ).confidence
    ).toBe('none')

    const genericPlan = buildQueryPlan({ rawName: 'Đầu nối JST XH 4P' })
    expect(
      evaluateCandidate(
        genericPlan,
        makeCandidate({ title: 'Đầu nối JST XH-4P thẳng 2.54mm', stockCount: 10 }),
        4
      ).confidence
    ).toBe('exact')

    expect(
      evaluateCandidate(
        genericPlan,
        makeCandidate({ title: 'Cáp JST XH 2.54mm', stockCount: 10 }),
        4
      ).confidence
    ).toBe('loose')
  })

  it('test_user_edited_query_drives_match_instead_of_stale_mpn_or_passive_fields', async () => {
    const icRow = makeRow({
      mpn: 'SMBJ15A',
      rawName: 'TVS Diode',
      footprint: 'DO-214AA',
      query: 'P6KE15A',
      bomQty: 5
    })

    const p6keCandidate = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-p6ke15a',
      title: 'Diode TVS P6KE15A 600W DO-15',
      priceVnd: 2200,
      inStock: true,
      stockCount: 50,
      packSize: 1
    })

    const icSearch = vi.fn<SearchFn>(async (shop, query) => {
      if (shop === 'thegioiic' && query === 'P6KE15A') return [p6keCandidate]
      return []
    })

    const icResult = await matchBomRow(icRow, { search: icSearch })
    expect(icResult.matchStatus).toBe('exact')
    expect(icResult.selectedProduct?.productId).toBe('tg-p6ke15a')
    expect(icSearch.mock.calls.map(([, q]) => q)).toEqual(['P6KE15A'])

    const passiveRow = makeRow({
      value: '100nF',
      footprint: '0402',
      rawName: 'Ceramic Cap',
      query: '100nF 0603',
      bomQty: 20
    })

    const cap0603Candidate = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-100nf-0603',
      title: 'Tụ dán 0603 100nF 50V gói 100 con',
      priceVnd: 4500,
      inStock: true,
      stockCount: 20,
      packSize: 100
    })

    const passiveSearch = vi.fn<SearchFn>(async (shop, query) => {
      if (shop === 'thegioiic' && query === '100nF 0603') return [cap0603Candidate]
      return []
    })

    const passiveResult = await matchBomRow(passiveRow, { search: passiveSearch })
    expect(passiveResult.matchStatus).toBe('exact')
    expect(passiveResult.selectedProduct?.productId).toBe('tg-100nf-0603')
    expect(passiveSearch.mock.calls.map(([, q]) => q)).toEqual(['100nF 0603'])
  })

  it('test_pickBestExact_prefers_priced_over_unpriced_contact_listings', async () => {
    const row = makeRow({
      mpn: 'SMBJ15A',
      query: 'SMBJ15A',
      bomQty: 5
    })

    const unpriced = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-contact',
      title: 'Diode TVS SMBJ15A 15V 600W',
      priceVnd: 0,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const priced = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-priced',
      title: 'Diode TVS SMBJ15A 15V 600W DO-214AA',
      priceVnd: 2500,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const search = vi.fn<SearchFn>(async (shop) => {
      if (shop === 'thegioiic') return [unpriced, priced]
      return []
    })

    const result = await matchBomRow(row, { search })
    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.productId).toBe('tg-priced')
  })

  it('uses enrichedSpec shopQueries, updates raw CAD query, attaches enrichedSpec, and prefers matching SMD/voltage/dimensions', async () => {
    const row = makeRow({
      value: '220 uF',
      footprint: 'cap_eeefk1e221p',
      query: '220 uF cap_eeefk1e221p',
      bomQty: 4
    })

    const enriched: EnrichedSpec = {
      componentType: 'Tụ nhôm',
      mounting: 'SMD',
      value: '220uF',
      voltage: '25V',
      dimensions: '8x10.2',
      shopQueries: [
        'tụ nhôm SMD 220uF 25V 8x10.2',
        'tụ nhôm SMD 220uF 25V',
        '220uF 25V SMD',
        'tụ nhôm SMD 220uF',
        '220uF SMD'
      ],
      source: 'offline',
      updatedAt: '2026-12-09T00:00:00.000Z'
    }

    const thtCheaper = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-tht-16v',
      title: 'Tụ hóa cắm THT 220uF 16V 6.3x7.7',
      priceVnd: 500,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const smdWrongSize = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-smd-16v',
      title: 'Tụ nhôm dán SMD 220uF 16V 6.3x7.7',
      priceVnd: 1200,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const smdExact = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-smd-25v-8x102',
      title: 'Tụ nhôm dán SMD 220uF 25V 8x10.2mm',
      priceVnd: 2500,
      inStock: true,
      stockCount: 100,
      packSize: 1
    })

    const search = vi.fn<SearchFn>(async (shop, query) => {
      if (shop === 'thegioiic' && query === 'tụ nhôm SMD 220uF 25V 8x10.2') {
        return [thtCheaper, smdWrongSize, smdExact]
      }
      return []
    })

    const result = await matchBomRow(row, {
      search,
      enrich: async () => enriched
    })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.productId).toBe('tg-smd-25v-8x102')
    expect(result.enrichedSpec).toEqual(enriched)
    expect(result.query).toBe('tụ nhôm SMD 220uF 25V 8x10.2')
    expect(search.mock.calls.map(([, q]) => q)).toEqual(['tụ nhôm SMD 220uF 25V 8x10.2'])
  })

  it('does not search raw CAD footprint when enrichedSpec provides shopQueries', async () => {
    const row = makeRow({
      footprint: 'JST_SM05B-SRSS-TBLFSN',
      query: 'JST_SM05B-SRSS-TBLFSN',
      bomQty: 2
    })

    const enriched: EnrichedSpec = {
      componentType: 'Header',
      mounting: 'SMD',
      packageName: 'JST SH 1.0mm 5P',
      shopQueries: ['JST SH 1.0mm 5P SMD', 'JST SH 5P', 'header SH 1.0mm 5P'],
      source: 'offline',
      updatedAt: '2026-12-09T00:00:00.000Z'
    }

    const jstCandidate = makeCandidate({
      shop: 'thegioiic',
      productId: 'tg-jst-sh-5p',
      title: 'Header đực JST SH 1.0mm 5P SMD dán',
      priceVnd: 1500,
      inStock: true,
      stockCount: 50,
      packSize: 1
    })

    const search = vi.fn<SearchFn>(async (shop, query) => {
      if (shop === 'thegioiic' && query === 'JST SH 1.0mm 5P SMD') {
        return [jstCandidate]
      }
      return []
    })

    const result = await matchBomRow(row, {
      search,
      enrich: async () => enriched
    })

    expect(result.matchStatus).toBe('exact')
    expect(result.selectedProduct?.productId).toBe('tg-jst-sh-5p')
    expect(result.query).toBe('JST SH 1.0mm 5P SMD')
    expect(search.mock.calls.map(([, q]) => q)).not.toContain('JST_SM05B-SRSS-TBLFSN')
  })
})
