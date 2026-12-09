import { describe, expect, it, vi } from 'vitest'
import type { CartActionContext, ShopAdapter } from '../../src/adapters/types'
import { syncCartsToShops, type CartSyncDeps } from '../../src/main/cart-sync'
import type { BomRow, ProductCandidate, ShopId } from '../../src/shared/types'

function makeProduct(
  shop: ShopId,
  productId: string,
  overrides: Partial<ProductCandidate> = {}
): ProductCandidate {
  return {
    shop,
    productId,
    title: `Product ${productId}`,
    url: `https://${shop}.example.com/p/${productId}`,
    priceVnd: 1000,
    inStock: true,
    stockCount: 100,
    packSize: 1,
    ...overrides
  }
}

function makeRow(id: string, overrides: Partial<BomRow> = {}): BomRow {
  return {
    id,
    designator: `U${id}`,
    rawName: `Part ${id}`,
    value: '10k',
    footprint: '0805',
    mpn: `MPN-${id}`,
    query: `MPN-${id}`,
    bomQty: 10,
    packSize: 1,
    orderQty: 10,
    matchStatus: 'exact',
    selectedProduct: makeProduct('thegioiic', `prod-${id}`),
    candidatesByShop: {},
    pushStatus: 'unpushed',
    confirmedByUser: false,
    ...overrides
  }
}

function makeMockAdapter(shop: ShopId, overrides: Partial<ShopAdapter> = {}): ShopAdapter {
  return {
    shop,
    displayName: shop,
    baseUrl: `https://${shop}.example.com`,
    cartUrl: `https://${shop}.example.com/cart`,
    checkoutUrl: `https://${shop}.example.com/checkout`,
    search: vi.fn(async () => []),
    parseSearchHtml: vi.fn(() => []),
    checkLogin: vi.fn(async () => true),
    clearCart: vi.fn(async () => undefined),
    addToCart: vi.fn(async () => undefined),
    ...overrides
  }
}

function makeMockContext(initialUrl = 'https://thegioiic.example.com'): CartActionContext {
  let currentUrl = initialUrl
  return {
    executeJs: vi.fn(async () => undefined as never),
    navigate: vi.fn(async (url: string) => {
      currentUrl = url
    }),
    getUrl: vi.fn(() => currentUrl)
  }
}

describe('syncCartsToShops', () => {
  it('test_blocks_unconfirmed_and_unmatched_rows_from_cart_push', async () => {
    const adapter = makeMockAdapter('thegioiic')
    const ctx = makeMockContext('https://thegioiic.example.com')

    const unconfirmedRow = makeRow('1', {
      matchStatus: 'needs_confirmation',
      confirmedByUser: false,
      selectedProduct: makeProduct('thegioiic', 'p-1')
    })
    const unmatchedRow = makeRow('2', {
      matchStatus: 'unmatched',
      selectedProduct: null
    })

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx)
    }

    const { updatedRows, report } = await syncCartsToShops(
      [unconfirmedRow, unmatchedRow],
      { clearExistingCart: false },
      deps
    )

    expect(adapter.addToCart).not.toHaveBeenCalled()
    expect(adapter.clearCart).not.toHaveBeenCalled()
    expect(ctx.navigate).not.toHaveBeenCalled()
    expect(report.results).toEqual([
      { rowId: '1', shop: 'thegioiic', status: 'blocked_unconfirmed' }
    ])
    expect(report.loginRequiredShops).toEqual([])
    expect(report.openedCheckoutShops).toEqual([])
    expect(updatedRows[0].pushStatus).toBe('unpushed')
    expect(updatedRows[1].pushStatus).toBe('unpushed')
  })

  it('test_allows_user_confirmed_loose_row_to_be_pushed', async () => {
    const adapter = makeMockAdapter('thegioiic')
    const ctx = makeMockContext('https://thegioiic.example.com')
    const product = makeProduct('thegioiic', 'p-loose', { packSize: 10 })

    const confirmedLooseRow = makeRow('1', {
      matchStatus: 'needs_confirmation',
      confirmedByUser: true,
      bomQty: 25,
      packSize: 10,
      orderQty: 3,
      selectedProduct: product
    })

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx)
    }

    const { updatedRows, report } = await syncCartsToShops(
      [confirmedLooseRow],
      { clearExistingCart: false },
      deps
    )

    expect(adapter.addToCart).toHaveBeenCalledTimes(1)
    expect(adapter.addToCart).toHaveBeenCalledWith(ctx, product, 3)
    expect(updatedRows[0].pushStatus).toBe('pushed')
    expect(updatedRows[0].pushError).toBeUndefined()
    expect(report.results).toEqual([
      { rowId: '1', shop: 'thegioiic', status: 'pushed' }
    ])
  })

  it('test_retry_after_partial_failure_only_pushes_failed_rows', async () => {
    const adapter = makeMockAdapter('thegioiic')
    const ctx = makeMockContext('https://thegioiic.example.com')
    const p1 = makeProduct('thegioiic', 'p-1')
    const p2 = makeProduct('thegioiic', 'p-2')
    const p3 = makeProduct('thegioiic', 'p-3')

    const rows: BomRow[] = [
      makeRow('1', { selectedProduct: p1, orderQty: 5, pushStatus: 'pushed' }),
      makeRow('2', {
        selectedProduct: p2,
        orderQty: 12,
        pushStatus: 'failed',
        pushError: 'Network error'
      }),
      makeRow('3', { selectedProduct: p3, orderQty: 2, pushStatus: 'pushed' })
    ]

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx)
    }

    const { updatedRows, report } = await syncCartsToShops(
      rows,
      { clearExistingCart: false },
      deps
    )

    expect(adapter.clearCart).not.toHaveBeenCalled()
    expect(adapter.addToCart).toHaveBeenCalledTimes(1)
    expect(adapter.addToCart).toHaveBeenCalledWith(ctx, p2, 12)
    expect(report.results).toEqual([
      { rowId: '1', shop: 'thegioiic', status: 'skipped_pushed' },
      { rowId: '3', shop: 'thegioiic', status: 'skipped_pushed' },
      { rowId: '2', shop: 'thegioiic', status: 'pushed' }
    ])
    expect(updatedRows[1].pushStatus).toBe('pushed')
    expect(updatedRows[1].pushError).toBeUndefined()
  })

  it('test_clear_existing_cart_flag_clears_and_pushes_all_confirmed_rows', async () => {
    const adapter = makeMockAdapter('icdayroi')
    const ctx = makeMockContext('https://icdayroi.example.com')
    const p1 = makeProduct('icdayroi', 'p-1')
    const p2 = makeProduct('icdayroi', 'p-2')

    const rows: BomRow[] = [
      makeRow('1', { selectedProduct: p1, orderQty: 4, pushStatus: 'pushed' }),
      makeRow('2', {
        selectedProduct: p2,
        orderQty: 7,
        matchStatus: 'needs_confirmation',
        confirmedByUser: true,
        pushStatus: 'unpushed'
      })
    ]

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx)
    }

    const { updatedRows, report } = await syncCartsToShops(
      rows,
      { clearExistingCart: true },
      deps
    )

    expect(adapter.clearCart).toHaveBeenCalledTimes(1)
    expect(adapter.clearCart).toHaveBeenCalledWith(ctx)
    expect(adapter.addToCart).toHaveBeenCalledTimes(2)
    expect(adapter.addToCart).toHaveBeenNthCalledWith(1, ctx, p1, 4)
    expect(adapter.addToCart).toHaveBeenNthCalledWith(2, ctx, p2, 7)
    expect(updatedRows.every((r) => r.pushStatus === 'pushed')).toBe(true)
    expect(report.results).toEqual([
      { rowId: '1', shop: 'icdayroi', status: 'pushed' },
      { rowId: '2', shop: 'icdayroi', status: 'pushed' }
    ])
  })

  it('test_aborts_shop_when_not_logged_in', async () => {
    const thegioiicAdapter = makeMockAdapter('thegioiic', {
      checkLogin: vi.fn(async () => false)
    })
    const icdayroiAdapter = makeMockAdapter('icdayroi', {
      checkLogin: vi.fn(async () => true)
    })

    const contexts: Record<ShopId, CartActionContext> = {
      thegioiic: makeMockContext('https://thegioiic.example.com'),
      icdayroi: makeMockContext('https://icdayroi.example.com'),
      tuyetnga: makeMockContext('https://tuyetnga.example.com')
    }

    const p1 = makeProduct('thegioiic', 'p-tg')
    const p2 = makeProduct('icdayroi', 'p-ic')
    const rows: BomRow[] = [
      makeRow('1', { selectedProduct: p1, orderQty: 5 }),
      makeRow('2', { selectedProduct: p2, orderQty: 3 })
    ]

    const deps: CartSyncDeps = {
      getAdapter: (shop) => (shop === 'thegioiic' ? thegioiicAdapter : icdayroiAdapter),
      getContext: vi.fn(async (shop: ShopId) => contexts[shop])
    }

    const { updatedRows, report } = await syncCartsToShops(
      rows,
      { clearExistingCart: true },
      deps
    )

    expect(thegioiicAdapter.checkLogin).toHaveBeenCalledTimes(1)
    expect(thegioiicAdapter.clearCart).not.toHaveBeenCalled()
    expect(thegioiicAdapter.addToCart).not.toHaveBeenCalled()
    expect(contexts.thegioiic.navigate).not.toHaveBeenCalled()

    expect(icdayroiAdapter.checkLogin).toHaveBeenCalledTimes(1)
    expect(icdayroiAdapter.clearCart).toHaveBeenCalledTimes(1)
    expect(icdayroiAdapter.addToCart).toHaveBeenCalledWith(contexts.icdayroi, p2, 3)

    expect(report.loginRequiredShops).toEqual(['thegioiic'])
    expect(report.openedCheckoutShops).toEqual(['icdayroi'])
    expect(updatedRows[0].pushStatus).toBe('unpushed')
    expect(updatedRows[1].pushStatus).toBe('pushed')
  })

  it('test_navigates_to_cart_url_after_successful_push', async () => {
    const adapter = makeMockAdapter('tuyetnga')
    const ctx = makeMockContext('https://tuyetnga.example.com')
    const p1 = makeProduct('tuyetnga', 'p-tn-1')

    const rows: BomRow[] = [makeRow('1', { selectedProduct: p1, orderQty: 2 })]
    const onProgress = vi.fn()

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx),
      onProgress
    }

    const { report } = await syncCartsToShops(
      rows,
      { clearExistingCart: false },
      deps
    )

    expect(ctx.navigate).toHaveBeenCalledTimes(1)
    expect(ctx.navigate).toHaveBeenCalledWith(adapter.cartUrl)
    expect(ctx.navigate).not.toHaveBeenCalledWith(adapter.checkoutUrl)
    expect(report.openedCheckoutShops).toEqual(['tuyetnga'])
    expect(onProgress).toHaveBeenCalled()
  })

  it('test_preserves_prior_shop_pushed_status_when_later_shop_setup_throws', async () => {
    const shop1Adapter = makeMockAdapter('thegioiic')
    const shop2Adapter = makeMockAdapter('icdayroi', {
      clearCart: vi.fn(async () => {
        throw new Error('Clear cart failed on icdayroi')
      })
    })
    const shop3Adapter = makeMockAdapter('tuyetnga')

    const contexts: Record<ShopId, CartActionContext> = {
      thegioiic: makeMockContext('https://thegioiic.example.com'),
      icdayroi: makeMockContext('https://icdayroi.example.com'),
      tuyetnga: makeMockContext('https://tuyetnga.example.com')
    }

    const p1 = makeProduct('thegioiic', 'p-tg-1')
    const p2 = makeProduct('icdayroi', 'p-ic-1')
    const p3 = makeProduct('tuyetnga', 'p-tn-1')

    const rows: BomRow[] = [
      makeRow('1', { selectedProduct: p1, orderQty: 5 }),
      makeRow('2', { selectedProduct: p2, orderQty: 3 }),
      makeRow('3', { selectedProduct: p3, orderQty: 2 })
    ]

    const adapters: Record<ShopId, ShopAdapter> = {
      thegioiic: shop1Adapter,
      icdayroi: shop2Adapter,
      tuyetnga: shop3Adapter
    }

    const deps: CartSyncDeps = {
      getAdapter: (shop) => adapters[shop],
      getContext: vi.fn(async (shop: ShopId) => {
        if (shop === 'tuyetnga') {
          throw new Error('WebContentsView unavailable')
        }
        return contexts[shop]
      })
    }

    const { updatedRows, report } = await syncCartsToShops(
      rows,
      { clearExistingCart: true },
      deps
    )

    expect(updatedRows[0].pushStatus).toBe('pushed')
    expect(updatedRows[0].pushError).toBeUndefined()
    expect(updatedRows[1].pushStatus).toBe('failed')
    expect(updatedRows[1].pushError).toBe('Clear cart failed on icdayroi')
    expect(updatedRows[2].pushStatus).toBe('failed')
    expect(updatedRows[2].pushError).toBe('WebContentsView unavailable')

    expect(report.openedCheckoutShops).toEqual(['thegioiic'])
    expect(report.results).toEqual([
      { rowId: '1', shop: 'thegioiic', status: 'pushed' },
      {
        rowId: '2',
        shop: 'icdayroi',
        status: 'failed',
        error: 'Clear cart failed on icdayroi'
      },
      {
        rowId: '3',
        shop: 'tuyetnga',
        status: 'failed',
        error: 'WebContentsView unavailable'
      }
    ])
  })

  it('test_preserves_pushed_status_when_post_push_navigate_throws', async () => {
    const adapter = makeMockAdapter('thegioiic')
    const ctx = makeMockContext('https://thegioiic.example.com')
    ctx.navigate = vi.fn(async () => {
      throw new Error('Navigation timeout')
    })

    const p1 = makeProduct('thegioiic', 'p-tg-1')
    const rows: BomRow[] = [makeRow('1', { selectedProduct: p1, orderQty: 4 })]

    const deps: CartSyncDeps = {
      getAdapter: () => adapter,
      getContext: vi.fn(async () => ctx)
    }

    const { updatedRows, report } = await syncCartsToShops(
      rows,
      { clearExistingCart: false },
      deps
    )

    expect(updatedRows[0].pushStatus).toBe('pushed')
    expect(report.results).toEqual([
      { rowId: '1', shop: 'thegioiic', status: 'pushed' }
    ])
    expect(report.openedCheckoutShops).toEqual([])
  })
})
