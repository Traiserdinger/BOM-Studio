import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { getAllShopAdapters, getShopAdapter } from '../../src/adapters'
import { thegioiicAdapter } from '../../src/adapters/thegioiic'
import type { CartActionContext } from '../../src/adapters/types'
import { parsePackSize } from '../../src/core/query-normalizer'
import type { ProductCandidate } from '../../src/shared/types'

const fixturePath = resolve(__dirname, 'fixtures/thegioiic-search.html')

describe('thegioiicAdapter', () => {
  it('test_parses_search_html_fixture', () => {
    const html = readFileSync(fixturePath, 'utf8')
    const results = thegioiicAdapter.parseSearchHtml(html)

    expect(results.length).toBeGreaterThan(0)
    for (const item of results) {
      expect(item.shop).toBe('thegioiic')
      expect(item.productId.length).toBeGreaterThan(0)
      expect(item.title.length).toBeGreaterThan(0)
      expect(item.priceVnd).toBeGreaterThan(0)
      expect(item.url.startsWith(thegioiicAdapter.baseUrl)).toBe(true)
      expect(typeof item.inStock).toBe('boolean')
      expect(item.stockCount === null || typeof item.stockCount === 'number').toBe(true)
      expect(item.packSize).toBeGreaterThanOrEqual(1)
      expect(item.packSize).toBe(parsePackSize(item.title))
    }

    // Verify numeric stockCount is extracted from real Next.js server-product-card payload
    expect(results.some((r) => typeof r.stockCount === 'number' && r.stockCount > 0)).toBe(true)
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
      shop: 'thegioiic',
      productId: '3899',
      title: 'AMS1117-ADJ IC Điều Chỉnh Điện Áp 1A SOT-223',
      url: 'https://www.thegioiic.com/ams1117-adj-ic-dieu-chinh-dien-ap-1a-sot-223',
      priceVnd: 4560,
      inStock: true,
      stockCount: 1068,
      packSize: 1
    }

    await thegioiicAdapter.addToCart(ctx, product, 5)

    expect(ctx.navigate).toHaveBeenCalledWith(thegioiicAdapter.baseUrl)
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toContain('/carts/add')
    expect(scripts[0]).toContain('3899')
    expect(scripts[0]).toContain('5')

    const failingCtx: CartActionContext = {
      getUrl: () => thegioiicAdapter.baseUrl,
      navigate: vi.fn(async () => {}),
      executeJs: async <T>(): Promise<T> => {
        return { ok: false, error: 'HTTP 401: Unauthorized' } as T
      }
    }

    await expect(thegioiicAdapter.addToCart(failingCtx, product, 2)).rejects.toThrow(/401|Unauthorized|thegioiic/i)
  })

  it('test_clear_cart_and_check_login', async () => {
    let currentUrl = 'https://www.thegioiic.com/gio-hang'
    const scripts: string[] = []
    const ctx: CartActionContext = {
      getUrl: () => currentUrl,
      navigate: vi.fn(async (url: string) => {
        currentUrl = url
      }),
      executeJs: async <T>(script: string): Promise<T> => {
        scripts.push(script)
        if (script.includes('localStorage.getItem')) {
          if (script.includes('/carts/')) {
            return { ok: true, deleted: 2 } as T
          }
          return true as T
        }
        return false as T
      }
    }

    const loggedIn = await thegioiicAdapter.checkLogin(ctx)
    expect(loggedIn).toBe(true)

    await thegioiicAdapter.clearCart(ctx)
    expect(scripts.some((s) => s.includes('/carts/'))).toBe(true)

    // Verify adapter registry wiring
    expect(getShopAdapter('thegioiic')).toBe(thegioiicAdapter)
    expect(getAllShopAdapters().map((a) => a.shop)).toEqual(['thegioiic', 'icdayroi', 'tuyetnga'])
  })
})
