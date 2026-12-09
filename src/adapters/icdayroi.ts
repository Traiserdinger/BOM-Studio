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

const BASE_URL = 'https://icdayroi.com'

function extractSlugId(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, '')
    return pathname.split('/').pop() || pathname
  } catch {
    return url
  }
}

export const icdayroiAdapter: ShopAdapter = {
  shop: 'icdayroi',
  displayName: 'ICDayRoi',
  baseUrl: BASE_URL,
  cartUrl: `${BASE_URL}/cart`,
  checkoutUrl: `${BASE_URL}/checkout`,

  async search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]> {
    const trimmed = query.trim()
    if (!trimmed) return []
    const url = `${BASE_URL}/search?query=${encodeURIComponent(trimmed)}`
    const html = await fetchSearchHtml(url, signal)
    return this.parseSearchHtml(html)
  },

  parseSearchHtml(html: string): ProductCandidate[] {
    const $ = cheerio.load(html)
    const cards = $('.product-loop-grid')
    const nodes = cards.length > 0 ? cards : $('.loop-grid, .item_product_main, .product-box')

    const results: ProductCandidate[] = []
    const seenUrls = new Set<string>()

    nodes.each((_, el) => {
      const card = $(el)
      const linkEl =
        card.find('.item-title a').first().length > 0
          ? card.find('.item-title a').first()
          : card.find('h3 a, .product-name a').first()
      const href = linkEl.attr('href')
      const url = toAbsoluteUrl(href, BASE_URL)
      if (!url || seenUrls.has(url)) return

      const title = (linkEl.text() || linkEl.attr('title') || '').replace(/\s+/g, ' ').trim()
      if (!title) return

      const priceText =
        card.find('.price-box .special-price .price').first().text().trim() ||
        card.find('.price-box .regular-price .price').first().text().trim() ||
        card.find('.price-box .price').first().text().trim() ||
        card.find('.price').first().text().trim()
      const priceVnd = parseVndPrice(priceText)

      const formId = card.find('form[id^="product-actions-"]').first().attr('id') || ''
      const formMatch = formId.match(/product-actions-(\d+)/)
      const variantId =
        card.find('input[name="variantId"]').first().attr('value')?.trim() || undefined
      const productId = formMatch?.[1] || variantId || extractSlugId(url)

      const cardTextLower = card.text().toLowerCase()
      const hasSoldOut =
        cardTextLower.includes('hết hàng') ||
        cardTextLower.includes('sold out') ||
        card.find('.sold-out, .out-of-stock').length > 0
      const hasAddButton =
        Boolean(variantId) || card.find('button.add_to_cart, .btn_buy').length > 0
      const inStock = !hasSoldOut && (hasAddButton || priceVnd > 0)

      const imgEl = card.find('.thumb-wrapper img, .product-thumbnail img, img').first()
      const imageUrl = normalizeImageUrl(imgEl.attr('src') || imgEl.attr('data-src'), BASE_URL)

      seenUrls.add(url)
      results.push({
        shop: 'icdayroi',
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
      const hasCustomer = Boolean(window.Bizweb && window.Bizweb.customer && window.Bizweb.customer.id);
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
      throw new Error(`icdayroi clearCart failed: ${result?.error ?? 'Unknown error'}`)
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
          const metaRes = await fetch(${JSON.stringify(`${productPath}.json`)}, {
            credentials: 'same-origin'
          });
          if (!metaRes.ok) {
            return { ok: false, error: 'Failed to resolve variantId: HTTP ' + metaRes.status };
          }
          const meta = await metaRes.json();
          variantId = String(meta?.variants?.[0]?.id ?? meta?.product?.variants?.[0]?.id ?? '');
        }
        if (!variantId) {
          return { ok: false, error: 'Could not determine variantId for ' + ${JSON.stringify(product.title)} };
        }
        const body = new URLSearchParams({ variantId, quantity: String(${qty}) });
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
        `icdayroi addToCart failed for "${product.title}": ${result?.error ?? 'Unknown error'}`
      )
    }
  }
}
