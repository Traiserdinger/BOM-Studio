import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { tuyetngaAdapter } from '../../src/adapters/tuyetnga'
import type { CartActionContext } from '../../src/adapters/types'
import { parsePackSize } from '../../src/core/query-normalizer'
import type { ProductCandidate } from '../../src/shared/types'

const fixturePath = resolve(__dirname, 'fixtures/tuyetnga-search.html')

describe('tuyetngaAdapter', () => {
  it('test_parses_search_html_fixture', () => {
    const html = readFileSync(fixturePath, 'utf8')
    const results = tuyetngaAdapter.parseSearchHtml(html)

    expect(results.length).toBeGreaterThan(0)
    for (const item of results) {
      expect(item.shop).toBe('tuyetnga')
      expect(item.productId.length).toBeGreaterThan(0)
      expect(item.title.length).toBeGreaterThan(0)
      expect(item.priceVnd).toBeGreaterThan(0)
      expect(item.url.startsWith(tuyetngaAdapter.baseUrl)).toBe(true)
      expect(typeof item.inStock).toBe('boolean')
      expect(item.stockCount === null || typeof item.stockCount === 'number').toBe(true)
      expect(item.packSize).toBeGreaterThanOrEqual(1)
      expect(item.packSize).toBe(parsePackSize(item.title))
    }

    // Verify variantId is extracted from real Haravan card markup
    expect(results.some((r) => Boolean(r.variantId))).toBe(true)
  })

  it('test_add_to_cart_invokes_expected_shop_script', async () => {
    const scripts: string[] = []
    let currentUrl = 'about:blank'
    const ctx: CartActionContext = {
      getUrl: () => currentUrl,
      navigate: vi.fn(async (url: string) => {
        currentUrl = url
      }),
      executeJs: async <T>(script: string): Promise<T> => {
        scripts.push(script)
        return { ok: true } as T
      }
    }

    const product: ProductCandidate = {
      shop: 'tuyetnga',
      productId: '1107250286',
      variantId: '1107250286',
      title: 'AMS1117 2.5V SMD SOT-223',
      url: 'https://dientutuyetnga.com/products/ams1117-2-5v-smd-sot-223',
      priceVnd: 4000,
      inStock: true,
      stockCount: null,
      packSize: 1
    }

    await tuyetngaAdapter.addToCart(ctx, product, 3)

    expect(ctx.navigate).toHaveBeenCalledWith(tuyetngaAdapter.baseUrl)
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toContain('/cart/add.js')
    expect(scripts[0]).toContain('1107250286')
    expect(scripts[0]).toContain('3')

    const failingCtx: CartActionContext = {
      getUrl: () => tuyetngaAdapter.baseUrl,
      navigate: vi.fn(async () => {}),
      executeJs: async <T>(): Promise<T> => {
        return { ok: false, error: 'HTTP 422: Sold out' } as T
      }
    }

    await expect(tuyetngaAdapter.addToCart(failingCtx, product, 3)).rejects.toThrow(/422|Sold out|tuyetnga/i)
  })

  it('test_clear_cart_and_check_login', async () => {
    const scripts: string[] = []
    const ctx: CartActionContext = {
      getUrl: () => tuyetngaAdapter.baseUrl,
      navigate: vi.fn(async () => {}),
      executeJs: async <T>(script: string): Promise<T> => {
        scripts.push(script)
        if (script.includes('/cart/clear.js')) {
          return { ok: true } as T
        }
        return false as T
      }
    }

    const loggedIn = await tuyetngaAdapter.checkLogin(ctx)
    expect(loggedIn).toBe(false)
    expect(scripts[0]).toContain('/account/logout')

    await tuyetngaAdapter.clearCart(ctx)
    expect(scripts[1]).toContain('/cart/clear.js')
  })
})
