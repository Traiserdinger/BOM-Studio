import { describe, expect, it, vi } from 'vitest'
import { icdayroiAdapter } from '../../src/adapters/icdayroi'
import { cleanText, createStorefrontAdapter } from '../../src/adapters/storefront'
import { tuyetngaAdapter } from '../../src/adapters/tuyetnga'
import type { CartActionContext } from '../../src/adapters/types'
import type { ProductCandidate } from '../../src/shared/types'

const demo = createStorefrontAdapter({
  shop: 'tuyetnga',
  displayName: 'Demo',
  baseUrl: 'https://demo.example',
  searchPath: (q) => `/search?q=${encodeURIComponent(q)}`,
  cardSelectors: ['.primary-card', '.fallback-card'],
  readCard(card) {
    const link = card.find('a').first()
    return {
      href: link.attr('href'),
      title: cleanText(link.text()),
      priceText: card.find('.price').first().text(),
      variantId: card.attr('data-variant') || undefined,
      productId: card.attr('data-product') || undefined,
      canAddToCart: card.find('button').length > 0,
      imageSrc: card.find('img').attr('src')
    }
  },
  customerGlobal: 'DemoShop',
  productJsonSuffix: '.json',
  addToCartVariantField: 'vid'
})

function recordingCtx(result: unknown = { ok: true }) {
  const scripts: string[] = []
  const ctx: CartActionContext = {
    getUrl: () => 'about:blank',
    navigate: vi.fn(async () => {}),
    executeJs: async <T>(script: string): Promise<T> => {
      scripts.push(script)
      return result as T
    }
  }
  return { ctx, scripts }
}

const product: ProductCandidate = {
  shop: 'tuyetnga',
  productId: 'p1',
  title: 'LM358 "DIP"',
  url: 'https://demo.example/products/lm358',
  priceVnd: 5000,
  inStock: true,
  stockCount: null,
  packSize: 1
}

describe('createStorefrontAdapter', () => {
  it('uses fallback card selectors, dedupes by URL and applies the stock rule', () => {
    const html = `
      <div class="fallback-card" data-product="42" data-variant="900">
        <a href="/products/a">  Tụ   100nF </a><span class="price">1.200₫</span><img src="//cdn/a.jpg">
      </div>
      <div class="fallback-card"><a href="/products/a">Duplicate</a><span class="price">1₫</span></div>
      <div class="fallback-card"><a href="/products/b">Hết hàng item</a><span class="price">2.000₫</span><button>Mua</button></div>
      <div class="fallback-card"><a href="/products/c">No price no button</a></div>
      <div class="fallback-card"><a href="/products/d"></a><span class="price">1₫</span></div>
      <div class="fallback-card"><a href="javascript:void 0">Bad link</a></div>`

    const results = demo.parseSearchHtml(html)

    expect(results.map((r) => r.url)).toEqual([
      'https://demo.example/products/a',
      'https://demo.example/products/b',
      'https://demo.example/products/c'
    ])
    expect(results[0]).toMatchObject({
      productId: '42',
      variantId: '900',
      title: 'Tụ 100nF',
      priceVnd: 1200,
      inStock: true,
      imageUrl: 'https://cdn/a.jpg'
    })
    expect(results[1]).toMatchObject({ productId: 'b', inStock: false })
    expect(results[1]).not.toHaveProperty('variantId')
    expect(results[2]).toMatchObject({ productId: 'c', priceVnd: 0, inStock: false })
  })

  it('builds cart scripts from the profile and prefixes errors with the shop', async () => {
    const { ctx, scripts } = recordingCtx()
    await demo.addToCart(ctx, product, 2.7)
    expect(ctx.navigate).toHaveBeenCalledWith('https://demo.example')
    expect(scripts[0]).toContain('/products/lm358.json')
    expect(scripts[0]).toContain('"vid": variantId')
    expect(scripts[0]).toContain('String(2)')

    const { ctx: loginCtx, scripts: loginScripts } = recordingCtx(true)
    await expect(demo.checkLogin(loginCtx)).resolves.toBe(true)
    expect(loginScripts[0]).toContain('window["DemoShop"]')

    const failing = recordingCtx({ ok: false, error: 'HTTP 422' }).ctx
    await expect(demo.addToCart(failing, product, 1)).rejects.toThrow(
      /^tuyetnga addToCart failed for "LM358 "DIP"": HTTP 422$/
    )
    await expect(demo.clearCart(failing)).rejects.toThrow('tuyetnga clearCart failed: HTTP 422')
  })

  it.each([
    ['icdayroi', icdayroiAdapter, '.json', '"variantId": variantId', 'window["Bizweb"]'],
    ['tuyetnga', tuyetngaAdapter, '.js', '"id": variantId', 'window["Haravan"]']
  ] as const)(
    '%s emits syntactically valid scripts for its platform',
    async (_name, adapter, suffix, field, global) => {
      const { ctx, scripts } = recordingCtx(true)
      await adapter.checkLogin(ctx)
      await adapter.clearCart({ ...ctx, executeJs: async <T>(s: string) => { scripts.push(s); return { ok: true } as T } })
      await adapter.addToCart(
        { ...ctx, executeJs: async <T>(s: string) => { scripts.push(s); return { ok: true } as T } },
        { ...product, shop: adapter.shop, url: `${adapter.baseUrl}/products/lm358` },
        1
      )
      expect(scripts).toHaveLength(3)
      for (const script of scripts) {
        expect(() => new Function(`return ${script}`)).not.toThrow()
      }
      expect(scripts[0]).toContain(global)
      expect(scripts[2]).toContain(`/products/lm358${suffix}`)
      expect(scripts[2]).toContain(field)
      expect(adapter.cartUrl).toBe(`${adapter.baseUrl}/cart`)
    }
  )
})
