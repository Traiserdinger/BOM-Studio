import { describe, expect, it, vi } from 'vitest'
import { decodeOfflineSpec, enrichBomRowSpec } from '../../src/core/spec-enricher'
import type { BomRow, EnrichedSpec, EnrichmentSettings } from '../../src/shared/types'

function makeRow(overrides: Partial<BomRow> = {}): BomRow {
  return {
    id: 'row-1',
    designator: 'C1',
    rawName: '',
    value: '',
    footprint: '',
    mpn: '',
    query: '',
    bomQty: 5,
    packSize: 1,
    orderQty: 5,
    matchStatus: 'pending',
    selectedProduct: null,
    candidatesByShop: {},
    pushStatus: 'unpushed',
    confirmedByUser: false,
    ...overrides
  }
}

const DEFAULT_SETTINGS: EnrichmentSettings = {
  enableWebLookup: true,
  geminiApiKey: ''
}

describe('decodeOfflineSpec', () => {
  it('decodes Panasonic SMD aluminum electrolytic cap_eeefk1e221p with known case size', () => {
    const spec = decodeOfflineSpec({
      value: '220 uF',
      footprint: 'cap_eeefk1e221p',
      query: '220 uF cap_eeefk1e221p'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Tụ nhôm')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.value).toBe('220uF')
    expect(spec?.voltage).toBe('25V')
    expect(spec?.dimensions).toBe('8x10.2')
    expect(spec?.source).toBe('offline')
    expect(spec?.shopQueries[0]).toBe('tụ nhôm SMD 220uF 25V 8x10.2')
    expect(spec?.shopQueries).toContain('tụ nhôm SMD 220uF 25V')
    expect(spec?.shopQueries).toContain('220uF 25V SMD')
    expect(spec?.shopQueries).toContain('tụ nhôm SMD 220uF')
    expect(spec?.shopQueries).toContain('220uF SMD')
  })

  it('decodes Panasonic CAP_EEEFP1V331AP with 35V, 330uF, 10x10.5', () => {
    const spec = decodeOfflineSpec({
      value: '330uF',
      footprint: 'CAP_EEEFP1V331AP'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Tụ nhôm')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.value).toBe('330uF')
    expect(spec?.voltage).toBe('35V')
    expect(spec?.dimensions).toBe('10x10.5')
    expect(spec?.shopQueries[0]).toBe('tụ nhôm SMD 330uF 35V 10x10.5')
  })

  it('omits dimensions for Panasonic EEE-FC1H100R when exact case size is unknown', () => {
    const spec = decodeOfflineSpec({
      mpn: 'EEE-FC1H100R'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Tụ nhôm')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.value).toBe('10uF')
    expect(spec?.voltage).toBe('50V')
    expect(spec?.dimensions).toBeUndefined()
    expect(spec?.shopQueries).toContain('tụ nhôm SMD 10uF 50V')
  })

  it('decodes IPC-7351 diode footprints DIOM6959X245N (SMC) and DIOM5336X250N (SMB)', () => {
    const smc = decodeOfflineSpec({
      value: 'SMCJ15A',
      footprint: 'DIOM6959X245N'
    })
    expect(smc).not.toBeNull()
    expect(smc?.componentType).toBe('Diode')
    expect(smc?.mounting).toBe('SMD')
    expect(smc?.packageName).toBe('SMC')
    expect(smc?.shopQueries.some((q) => q.includes('SMC'))).toBe(true)

    const smb = decodeOfflineSpec({
      footprint: 'DIOM5336X250N'
    })
    expect(smb).not.toBeNull()
    expect(smb?.componentType).toBe('Diode')
    expect(smb?.mounting).toBe('SMD')
    expect(smb?.packageName).toBe('SMB')
  })

  it('decodes IPC-7351 power inductor INDPM120120X800N as 12x12 SMD', () => {
    const spec = decodeOfflineSpec({
      value: '10uH',
      footprint: 'INDPM120120X800N'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Cuộn cảm')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.dimensions).toBe('12x12')
    expect(spec?.shopQueries.some((q) => q.includes('12x12'))).toBe(true)
    expect(spec?.shopQueries.some((q) => q.includes('10uH'))).toBe(true)
  })

  it('decodes IPC-7351 fuse FUSC6125X279N as 2410 SMD', () => {
    const spec = decodeOfflineSpec({
      value: '5A',
      footprint: 'FUSC6125X279N'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Cầu chì')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.packageName).toBe('2410')
  })

  it('decodes JST_SM05B-SRSS-TBLFSN connector', () => {
    const spec = decodeOfflineSpec({
      footprint: 'JST_SM05B-SRSS-TBLFSN',
      query: 'JST_SM05B-SRSS-TBLFSN'
    })

    expect(spec).not.toBeNull()
    expect(spec?.componentType).toBe('Header')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.packageName).toBe('JST SH 1.0mm 5P')
    expect(spec?.shopQueries).toEqual([
      'JST SH 1.0mm 5P SMD',
      'JST SH 5P',
      'header SH 1.0mm 5P'
    ])
  })

  it('decodes amass_xt30upb-m and XT60 power jacks', () => {
    const xt30 = decodeOfflineSpec({
      footprint: 'amass_xt30upb-m',
      query: 'amass_xt30upb-m'
    })
    expect(xt30).not.toBeNull()
    expect(xt30?.componentType).toBe('Jack nguồn')
    expect(xt30?.packageName).toBe('XT30')
    expect(xt30?.shopQueries).toEqual(['Jack XT30', 'XT30'])

    const xt60 = decodeOfflineSpec({
      footprint: 'AMASS_XT60PW-M'
    })
    expect(xt60?.packageName).toBe('XT60')
    expect(xt60?.shopQueries).toEqual(['Jack XT60', 'XT60'])
  })

  it('returns null for simple standard passives like 100nF 0402', () => {
    expect(decodeOfflineSpec({ value: '100nF', footprint: '0402', query: '100nF 0402' })).toBeNull()
    expect(decodeOfflineSpec({ value: '10k', footprint: '0603', query: '10k 0603' })).toBeNull()
  })
})

describe('enrichBomRowSpec', () => {
  it('skips network calls for simple standard passives like 100nF 0402', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    const row = makeRow({ value: '100nF', footprint: '0402', query: '100nF 0402' })

    const spec = await enrichBomRowSpec(row, {
      settings: DEFAULT_SETTINGS,
      cache: {},
      fetchFn
    })

    expect(spec).toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('returns rich offline spec without network call when dimensions are already known', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    const row = makeRow({
      value: '220 uF',
      footprint: 'cap_eeefk1e221p',
      query: '220 uF cap_eeefk1e221p'
    })

    const spec = await enrichBomRowSpec(row, {
      settings: DEFAULT_SETTINGS,
      cache: {},
      fetchFn
    })

    expect(spec?.source).toBe('offline')
    expect(spec?.dimensions).toBe('8x10.2')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('uses Tier 2A web lookup to extract dimensions from DuckDuckGo HTML and caches result', async () => {
    const html = `
      <div class="result">
        <a class="result__snippet">
          Panasonic EEE-FC1H100R Aluminum Electrolytic Capacitor SMD 10uF 50V 5 x 5.8mm surface mount
        </a>
      </div>
    `
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(html, { status: 200 }))
    const cache: Record<string, EnrichedSpec> = {}
    const saveCache = vi.fn((key: string, spec: EnrichedSpec) => {
      cache[key] = spec
    })

    const row = makeRow({
      value: '10uF',
      mpn: 'EEE-FC1H100R',
      footprint: 'cap_eeefc1h100r',
      query: '10uF cap_eeefc1h100r'
    })

    const spec = await enrichBomRowSpec(row, {
      settings: DEFAULT_SETTINGS,
      cache,
      saveCache,
      fetchFn
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(spec?.source).toBe('web')
    expect(spec?.mounting).toBe('SMD')
    expect(spec?.voltage).toBe('50V')
    expect(spec?.dimensions).toBe('5x5.8')
    expect(spec?.shopQueries[0]).toBe('tụ nhôm SMD 10uF 50V 5x5.8')
    expect(saveCache).toHaveBeenCalledTimes(1)

    // Second call hits cache and does not call fetchFn again
    const cachedSpec = await enrichBomRowSpec(row, {
      settings: DEFAULT_SETTINGS,
      cache,
      saveCache,
      fetchFn
    })
    expect(cachedSpec).toEqual(spec)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('uses Tier 2B Gemini JSON response when geminiApiKey is configured', async () => {
    const geminiPayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  componentType: 'Tụ nhôm',
                  mounting: 'SMD',
                  value: '470uF',
                  voltage: '25V',
                  dimensions: '10x10.2',
                  shopQueries: [
                    'tụ nhôm SMD 470uF 25V 10x10.2',
                    'tụ nhôm SMD 470uF 25V',
                    '470uF 25V SMD'
                  ]
                })
              }
            ]
          }
        }
      ]
    }

    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      expect(String(url)).toContain('generativelanguage.googleapis.com')
      expect(String(url)).toContain('gemini-2.5-flash')
      return new Response(JSON.stringify(geminiPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })

    const saveCache = vi.fn()
    const row = makeRow({
      value: '470uF',
      footprint: 'cap_eeefk1e471p',
      query: '470uF cap_eeefk1e471p'
    })

    const spec = await enrichBomRowSpec(row, {
      settings: { enableWebLookup: true, geminiApiKey: 'test-gemini-key' },
      cache: {},
      saveCache,
      fetchFn
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(spec?.source).toBe('gemini')
    expect(spec?.dimensions).toBe('10x10.2')
    expect(spec?.voltage).toBe('25V')
    expect(spec?.shopQueries[0]).toBe('tụ nhôm SMD 470uF 25V 10x10.2')
    expect(saveCache).toHaveBeenCalledTimes(1)
  })

  it('falls back gracefully to offline spec when network request times out or fails', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error('AbortError: timeout')
    })

    const row = makeRow({
      value: '10uF',
      mpn: 'EEE-FC1H100R',
      footprint: 'cap_eeefc1h100r'
    })

    const spec = await enrichBomRowSpec(row, {
      settings: { enableWebLookup: true, geminiApiKey: 'test-key' },
      cache: {},
      fetchFn
    })

    expect(spec).not.toBeNull()
    expect(spec?.source).toBe('offline')
    expect(spec?.value).toBe('10uF')
    expect(spec?.voltage).toBe('50V')
  })
})
