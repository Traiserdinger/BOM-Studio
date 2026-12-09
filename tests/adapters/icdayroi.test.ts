import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { icdayroiAdapter } from '../../src/adapters/icdayroi'
import type { CartActionContext } from '../../src/adapters/types'
import { parsePackSize } from '../../src/core/query-normalizer'
import type { ProductCandidate } from '../../src/shared/types'

const fixturePath = resolve(__dirname, 'fixtures/icdayroi-search.html')

describe('icdayroiAdapter', () => {
  it('test_parses_search_html_fixture', () => {
    const html = readFileSync(fixturePath, 'utf8')
    const results = icdayroiAdapter.parseSearchHtml(html)

    expect(results.length).toBeGreaterThan(0)
    for (const item of results) {
      expect(item.shop).toBe('icdayroi')
      expect(item.productId.length).toBeGreaterThan(0)
      expect(item.title.length).toBeGreaterThan(0)
      expect(item.priceVnd).toBeGreaterThan(0)
      expect(item.url.startsWith(icdayroiAdapter.baseUrl)).toBe(true)
      expect(typeof item.inStock).toBe('boolean')
      expect(item.stockCount === null || typeof item.stockCount === 'number').toBe(true)
      expect(item.packSize).toBeGreaterThanOrEqual(1)
      expect(item.packSize).toBe(parsePackSize(item.title))
    }

    // Verify variantId is extracted from real Sapo card markup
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
      shop: 'icdayroi',
      productId: '6497919',
      variantId: '10343556',
      title: 'AMS1117-ADJ',
      url: 'https://icdayroi.com/ams1117-adj',
      priceVnd: 1200,
      inStock: true,
      stockCount: null,
      packSize: 1
    }

    await icdayroiAdapter.addToCart(ctx, product, 10)

    expect(ctx.navigate).toHaveBeenCalledWith(icdayroiAdapter.baseUrl)
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toContain('/cart/add.js')
    expect(scripts[0]).toContain('10343556')
    expect(scripts[0]).toContain('10')

    const failingCtx: CartActionContext = {
      getUrl: () => icdayroiAdapter.baseUrl,
      navigate: vi.fn(async () => {}),
      executeJs: async <T>(): Promise<T> => {
        return { ok: false, error: 'Out of stock' } as T
      }
    }

    await expect(icdayroiAdapter.addToCart(failingCtx, product, 10)).rejects.toThrow(/Out of stock|icdayroi/i)
  })

  it('test_clear_cart_and_check_login', async () => {
    const scripts: string[] = []
    const ctx: CartActionContext = {
      getUrl: () => icdayroiAdapter.baseUrl,
      navigate: vi.fn(async () => {}),
      executeJs: async <T>(script: string): Promise<T> => {
        scripts.push(script)
        if (script.includes('/cart/clear.js')) {
          return { ok: true } as T
        }
        return true as T
      }
    }

    const loggedIn = await icdayroiAdapter.checkLogin(ctx)
    expect(loggedIn).toBe(true)
    expect(scripts[0]).toContain('/account/logout')

    await icdayroiAdapter.clearCart(ctx)
    expect(scripts[1]).toContain('/cart/clear.js')
  })
})
