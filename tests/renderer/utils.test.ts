import { describe, expect, it } from 'vitest'
import {
  createManualBomRow,
  formatPackRule,
  isRowReadyToPush,
  passesPushGate
} from '../../src/renderer/utils'
import type { ProductCandidate } from '../../src/shared/types'

describe('formatPackRule', () => {
  it('shows pack size first', () => {
    expect(formatPackRule(100, 20, 10)).toBe('100/gói')
  })

  it('shows TheGioiIC MOQ with step', () => {
    expect(formatPackRule(1, 20, 10)).toBe('≥20 (+10)')
  })

  it('omits a step of 1', () => {
    expect(formatPackRule(1, 5, 1)).toBe('≥5')
  })

  it('falls back to the single-unit label', () => {
    expect(formatPackRule(1)).toBe('1')
    expect(formatPackRule(1, undefined, undefined, '1 cái')).toBe('1 cái')
  })
})

describe('isRowReadyToPush', () => {
  const product = { shop: 'thegioiic', productId: 'p1' } as ProductCandidate

  it('blocks rows without a product', () => {
    expect(isRowReadyToPush({ ...createManualBomRow('100nf', 1), matchStatus: 'exact' })).toBe(false)
  })

  it('blocks unconfirmed needs_confirmation rows', () => {
    const row = {
      ...createManualBomRow('100nf', 1),
      selectedProduct: product,
      matchStatus: 'needs_confirmation' as const
    }
    expect(isRowReadyToPush(row)).toBe(false)
    expect(isRowReadyToPush({ ...row, confirmedByUser: true })).toBe(true)
  })

  it('accepts exact matches', () => {
    const row = { ...createManualBomRow('100nf', 1), selectedProduct: product, matchStatus: 'exact' as const }
    expect(isRowReadyToPush(row)).toBe(true)
  })

  it('skips rows already pushed unless the old cart is cleared, like cart-sync', () => {
    const row = {
      ...createManualBomRow('100nf', 1),
      selectedProduct: product,
      matchStatus: 'exact' as const,
      pushStatus: 'pushed' as const
    }
    expect(isRowReadyToPush(row)).toBe(false)
    expect(isRowReadyToPush(row, { clearExistingCart: true })).toBe(true)
    expect(passesPushGate(row)).toBe(true)
  })
})
