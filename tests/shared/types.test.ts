import { describe, expect, it } from 'vitest'
import { DEFAULT_SHOP_PRIORITY } from '../../src/shared/types'

describe('shared BOM domain types', () => {
  it('defines DEFAULT_SHOP_PRIORITY in the required shop order', () => {
    expect(DEFAULT_SHOP_PRIORITY).toEqual(['thegioiic', 'icdayroi', 'tuyetnga'])
  })
})
