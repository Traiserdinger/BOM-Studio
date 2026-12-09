import * as cheerio from 'cheerio'
import { parsePackSize } from '../core/query-normalizer'
import type { ProductCandidate } from '../shared/types'
import {
  ensureShopOrigin,
  fetchSearchHtml,
  normalizeImageUrl,
  parseVndPrice,
  toAbsoluteUrl,
  type CartActionContext,
  type ScriptActionResult,
  type ShopAdapter
} from './types'

const BASE_URL = 'https://dientutuyetnga.com'

function extractSlugId(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, '')
    return pathname.split('/').pop() || pathname
  } catch {
    return url
  }
}

export const tuyetngaAdapter: ShopAdapter = {
  shop: 'tuyetnga',
  displayName: 'Điện Tử Tuyết Nga',
  baseUrl: BASE_URL,
  cartUrl: `${BASE_URL}/cart`,
  checkoutUrl: `${BASE_URL}/checkout`,

  async search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]> {
    const trimmed = query.trim()
    if (!trimmed) return []
    const url = `${BASE_URL}/search?type=product&q=${encodeURIComponent(trimmed)}`
    const html = await fetchSearchHtml(url, signal)
    return this.parseSearchHtml(html)
  },

  parseSearchHtml(html: string): ProductCandidate[] {
    const $ = cheerio.load(html)
    const cards = $('.product-item')
    const nodes = cards.length > 0 ? cards : $('.product-item-loop, .product-block, .pro-loop')

    const results: ProductCandidate[] = []
    const seenUrls = new Set<string>()

    nodes.each((_, el) => {
      const card = $(el)
      const linkEl =
        card.find('.ProductDetails a').first().length > 0
          ? card.find('.ProductDetails a').first()
          : card.find('h3 a, .pro-name a, a[href*="/products/"]').first()
      const href = linkEl.attr('href')
      const url = toAbsoluteUrl(href, BASE_URL)
      if (!url || seenUrls.has(url)) return

      const imgEl = card.find('.ProductImage img, img').first()
      const title = (
        linkEl.text() ||
        linkEl.attr('title') ||
        imgEl.attr('title') ||
        imgEl.attr('alt') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
      if (!title) return

      const priceText =
        card.find('.ProductPrice .special-price .price').first().text().trim() ||
        card.find('.ProductPrice .price').first().text().trim() ||
        card.find('.pro-price').first().text().trim()
      const priceVnd = parseVndPrice(priceText)

      const variantId =
        card.find('.ProductActionAdd a[data-id]').first().attr('data-id')?.trim() ||
        card.find('input[name="id"]').first().attr('value')?.trim() ||
        undefined
      const productId = variantId || extractSlugId(url)

      const cardTextLower = card.text().toLowerCase()
      const hasSoldOut =
        cardTextLower.includes('hết hàng') ||
        cardTextLower.includes('sold out') ||
        card.find('.sold-out, .out-of-stock').length > 0
      const inStock = !hasSoldOut && (Boolean(variantId) || priceVnd > 0)

      const imageUrl = normalizeImageUrl(imgEl.attr('src') || imgEl.attr('data-src'), BASE_URL)

      seenUrls.add(url)
      results.push({
        shop: 'tuyetnga',
        productId,
        ...(variantId ? { variantId } : {}),
        title,
        url,
        priceVnd,
        inStock,
        stockCount: null,
        packSize: parsePackSize(title),
        ...(imageUrl ? { imageUrl } : {})
      })
    })

    return results
  },

  async checkLogin(ctx: CartActionContext): Promise<boolean> {
    await ensureShopOrigin(ctx, BASE_URL)
    const script = `(() => {
      const hasLogout = Boolean(document.querySelector('a[href*="/account/logout"]'));
      const hasCustomer = Boolean(window.Haravan && window.Haravan.customer && window.Haravan.customer.id);
      return hasLogout || hasCustomer;
    })()`
    const result = await ctx.executeJs<boolean>(script)
    return Boolean(result)
  },

  async clearCart(ctx: CartActionContext): Promise<void> {
    await ensureShopOrigin(ctx, BASE_URL)
    const script = `(async () => {
      try {
        const res = await fetch('/cart/clear.js', {
          method: 'POST',
          credentials: 'same-origin'
        });
        if (!res.ok) {
          return { ok: false, error: 'HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200) };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    })()`
    const result = await ctx.executeJs<ScriptActionResult>(script)
    if (!result?.ok) {
      throw new Error(`tuyetnga clearCart failed: ${result?.error ?? 'Unknown error'}`)
    }
  },

  async addToCart(
    ctx: CartActionContext,
    product: ProductCandidate,
    quantity: number
  ): Promise<void> {
    const qty = Math.max(1, Math.floor(quantity))
    await ensureShopOrigin(ctx, BASE_URL)

    const productPath = new URL(product.url, BASE_URL).pathname
    const script = `(async () => {
      try {
        let variantId = ${JSON.stringify(product.variantId ?? '')};
        if (!variantId) {
          const metaRes = await fetch(${JSON.stringify(`${productPath}.js`)}, {
            credentials: 'same-origin'
          });
          if (!metaRes.ok) {
            return { ok: false, error: 'Failed to resolve variantId: HTTP ' + metaRes.status };
          }
          const meta = await metaRes.json();
          variantId = String(meta?.variants?.[0]?.id ?? '');
        }
        if (!variantId) {
          return { ok: false, error: 'Could not determine variantId for ' + ${JSON.stringify(product.title)} };
        }
        const body = new URLSearchParams({ id: variantId, quantity: String(${qty}) });
        const res = await fetch('/cart/add.js', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: body.toString()
        });
        if (!res.ok) {
          return { ok: false, error: 'HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200) };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    })()`

    const result = await ctx.executeJs<ScriptActionResult>(script)
    if (!result?.ok) {
      throw new Error(
        `tuyetnga addToCart failed for "${product.title}": ${result?.error ?? 'Unknown error'}`
      )
    }
  }
}
