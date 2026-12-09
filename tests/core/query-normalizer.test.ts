import { describe, expect, it } from 'vitest'
import {
  buildQueryPlan,
  calcOrderQty,
  canonicalizePassiveValue,
  extractFootprint,
  parsePackSize
} from '../../src/core/query-normalizer'

describe('query-normalizer', () => {
  it('test_passive_query_generates_normalized_and_equivalent_fallbacks', () => {
    const planA = buildQueryPlan({ query: '100nf 0402' })
    expect(planA.kind).toBe('passive')
    expect(planA.canonicalValue).toBe('100nf')
    expect(planA.footprint).toBe('0402')
    expect(planA.queries).toContain('100nF 0402')
    expect(planA.queries).toContain('0.1uF 0402')

    const planB = buildQueryPlan({ query: '0.1uF SMD0402' })
    expect(planB.kind).toBe('passive')
    expect(planB.canonicalValue).toBe('100nf')
    expect(planB.footprint).toBe('0402')
    expect(planB.normalizedKey).toBe(planA.normalizedKey)
  })

  it('test_resistor_shorthand_canonicalization', () => {
    const planA = buildQueryPlan({ query: '4k7 0603' })
    const planB = buildQueryPlan({ query: '4.7kΩ 0603' })

    expect(planA.kind).toBe('passive')
    expect(planA.canonicalValue).toBe('4.7k')
    expect(planA.footprint).toBe('0603')

    expect(planB.kind).toBe('passive')
    expect(planB.canonicalValue).toBe('4.7k')
    expect(planB.footprint).toBe('0603')

    expect(planA.normalizedKey).toBe(planB.normalizedKey)
  })

  it('test_canonicalize_passive_value_variants', () => {
    expect(canonicalizePassiveValue('0.1uF')).toBe('100nf')
    expect(canonicalizePassiveValue('0.1µF')).toBe('100nf')
    expect(canonicalizePassiveValue('100n')).toBe('100nf')
    expect(canonicalizePassiveValue('100nF')).toBe('100nf')
    expect(canonicalizePassiveValue('1000pF')).toBe('1nf')
    expect(canonicalizePassiveValue('4n7')).toBe('4.7nf')
    expect(canonicalizePassiveValue('4k7')).toBe('4.7k')
    expect(canonicalizePassiveValue('4.7kΩ')).toBe('4.7k')
    expect(canonicalizePassiveValue('100R')).toBe('100r')
    expect(canonicalizePassiveValue('4R7')).toBe('4.7r')
    expect(canonicalizePassiveValue('10kΩ')).toBe('10k')
    expect(canonicalizePassiveValue('1M')).toBe('1m')
    expect(canonicalizePassiveValue('4.7uH')).toBe('4.7uh')
    expect(canonicalizePassiveValue('100nH')).toBe('100nh')

    // Non-passive tokens must return null
    expect(canonicalizePassiveValue('0402')).toBeNull()
    expect(canonicalizePassiveValue('50V')).toBeNull()
    expect(canonicalizePassiveValue('600W')).toBeNull()
    expect(canonicalizePassiveValue('SMBJ15A-TR')).toBeNull()
    expect(canonicalizePassiveValue('1N4148')).toBeNull()
    expect(canonicalizePassiveValue('5m')).toBeNull()
    expect(canonicalizePassiveValue('4P')).toBeNull()
  })

  it('test_extract_footprint_variants', () => {
    expect(extractFootprint('SMD0402')).toBe('0402')
    expect(extractFootprint('R0402')).toBe('0402')
    expect(extractFootprint('C0402')).toBe('0402')
    expect(extractFootprint('0402')).toBe('0402')
    expect(extractFootprint('0603')).toBe('0603')
    expect(extractFootprint('0805')).toBe('0805')
    expect(extractFootprint('1206')).toBe('1206')
    expect(extractFootprint('2512')).toBe('2512')
    expect(extractFootprint('SOT-23')).toBe('SOT-23')
    expect(extractFootprint('sot23')).toBe('SOT-23')
    expect(extractFootprint('SOP-8')).toBe('SOP-8')
    expect(extractFootprint('SOIC-8')).toBe('SOIC-8')
    expect(extractFootprint('QFN')).toBe('QFN')
    expect(extractFootprint('LQFP')).toBe('LQFP')
    expect(extractFootprint('Diode TVS SMBJ15A 15V 600W DO-214AA')).toBe('DO-214AA')
    expect(extractFootprint('Diode SMB')).toBe('SMB')
    expect(extractFootprint('SMBJ15A-TR')).toBeNull()
    expect(extractFootprint('RC0603FR-0710KL')).toBeNull()
  })

  it('test_ic_mpn_generates_suffix_stripped_and_prefix_fallbacks', () => {
    const plan = buildQueryPlan({ mpn: 'SMBJ15A-TR' })
    expect(plan.kind).toBe('ic')
    expect(plan.mpn).toBe('SMBJ15A-TR')
    expect(plan.queries.slice(0, 4)).toEqual([
      'SMBJ15A-TR',
      'SMBJ15A',
      'SMBJ15',
      'SMBJ'
    ])
    expect(new Set(plan.queries).size).toBe(plan.queries.length)

    // Also works when passed via query without explicit mpn field
    const planFromQuery = buildQueryPlan({ query: 'SMBJ15A-TR' })
    expect(planFromQuery.kind).toBe('ic')
    expect(planFromQuery.mpn).toBe('SMBJ15A-TR')
    expect(planFromQuery.queries.slice(0, 4)).toEqual([
      'SMBJ15A-TR',
      'SMBJ15A',
      'SMBJ15',
      'SMBJ'
    ])
  })

  it('test_generic_component_plan', () => {
    const plan = buildQueryPlan({ rawName: 'Đầu nối JST XH 4P' })
    expect(plan.kind).toBe('generic')
    expect(plan.queries).toEqual(['Đầu nối JST XH 4P'])
    expect(plan.normalizedKey).toBeTruthy()
  })

  it('test_pack_size_parser_extracts_valid_pack_units', () => {
    expect(parsePackSize('Tụ dán 0402 100nF 50V (gói 100 con)')).toBe(100)
    expect(parsePackSize('Điện trở dán 0603 10K dây 50 cái')).toBe(50)
    expect(parsePackSize('Combo 20 tụ gốm 100nF')).toBe(20)
    expect(parsePackSize('Tụ 0402 100nF 10pcs')).toBe(10)
    expect(parsePackSize('IC logic vỉ 5 chiếc')).toBe(5)
    expect(parsePackSize('Bộ 2 cặp jack XT60')).toBe(2)
  })

  it('test_pack_size_parser_ignores_voltage_wattage_and_footprint', () => {
    expect(parsePackSize('Diode TVS SMBJ15A 15V 600W DO-214AA')).toBe(1)
    expect(parsePackSize('Tụ dán 0402 100nF 50V X7R')).toBe(1)
    expect(parsePackSize('Gói 0402 100nF 50V')).toBe(1)
  })

  it('test_calc_order_qty_rounds_up_by_pack_size', () => {
    expect(calcOrderQty(20, 100)).toBe(1)
    expect(calcOrderQty(120, 100)).toBe(2)
    expect(calcOrderQty(5, 1)).toBe(5)
    expect(calcOrderQty(10, 0)).toBe(10)
    expect(calcOrderQty(10, -2)).toBe(10)
    expect(calcOrderQty(0, 100)).toBe(0)
    // TheGioiIC MOQ = 20, step = 10
    expect(calcOrderQty(7, 1, 20, 10)).toBe(20)
    expect(calcOrderQty(11, 1, 20, 10)).toBe(20)
    expect(calcOrderQty(20, 1, 20, 10)).toBe(20)
    expect(calcOrderQty(21, 1, 20, 10)).toBe(30)
    expect(calcOrderQty(30, 1, 20, 10)).toBe(30)
  })

  it('test_user_edited_query_overrides_stale_structured_fields', () => {
    const editedIc = buildQueryPlan({
      mpn: 'SMBJ15A',
      rawName: 'TVS Diode',
      footprint: 'DO-214AA',
      query: 'P6KE15A'
    })
    expect(editedIc.kind).toBe('ic')
    expect(editedIc.mpn).toBe('P6KE15A')
    expect(editedIc.queries[0]).toBe('P6KE15A')
    expect(editedIc.queries).not.toContain('SMBJ15A')

    const editedPassive = buildQueryPlan({
      value: '100nF',
      footprint: '0402',
      rawName: 'Ceramic Cap',
      query: '100nF 0603'
    })
    expect(editedPassive.kind).toBe('passive')
    expect(editedPassive.canonicalValue).toBe('100nf')
    expect(editedPassive.footprint).toBe('0603')
    expect(editedPassive.queries).toContain('100nF 0603')
    expect(editedPassive.queries).not.toContain('100nF 0402')
  })
})
