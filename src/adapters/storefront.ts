import * as cheerio from 'cheerio'
import { parsePackSize } from '../core/query-normalizer'
import type { ProductCandidate, ShopId } from '../shared/types'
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

/** What a storefront theme exposes for one product card on its search page. */
export interface StorefrontCard {
  href: string | undefined
  title: string
  priceText: string
  variantId?: string
  /** Theme-specific product id; falls back to variantId, then the URL slug. */
  productId?: string
  /** True when the card shows an add-to-cart control. */
  canAddToCart: boolean
  imageSrc: string | undefined
}

/**
 * The few facts that differ between Shopify-style storefronts (Sapo, Haravan).
 * Everything else (search fetch, card dedupe, stock rule, cart scripts) lives in
 * createStorefrontAdapter.
 */
export interface StorefrontProfile {
  shop: ShopId
  displayName: string
  baseUrl: string
  /** Path + query of the search page for an already-trimmed query. */
  searchPath(query: string): string
  /** Card selectors tried in order; the first that matches anything wins. */
  cardSelectors: string[]
  readCard(card: cheerio.Cheerio<any>): StorefrontCard
  /** Global the theme sets for a signed-in customer, e.g. 'Bizweb' or 'Haravan'. */
  customerGlobal: string
  /** Suffix appended to a product path to fetch its JSON, e.g. '.json' or '.js'. */
  productJsonSuffix: string
  /** Form field name for the variant id in POST /cart/add.js. */
  addToCartVariantField: string
}

function extractSlugId(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, '')
    return pathname.split('/').pop() || pathname
  } catch {
    return url
  }
}

export function cleanText(text: string | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim()
}

export function createStorefrontAdapter(profile: StorefrontProfile): ShopAdapter {
  const { shop, baseUrl } = profile

  const parseSearchHtml = (html: string): ProductCandidate[] => {
    const $ = cheerio.load(html)
    let nodes = $(profile.cardSelectors[0])
    for (const selector of profile.cardSelectors.slice(1)) {
      if (nodes.length > 0) break
      nodes = $(selector)
    }

    const results: ProductCandidate[] = []
    const seenUrls = new Set<string>()

    nodes.each((_, el) => {
      const card = $(el)
      const parsed = profile.readCard(card)
      const url = toAbsoluteUrl(parsed.href, baseUrl)
      if (!url || seenUrls.has(url)) return
      if (!parsed.title) return

      const priceVnd = parseVndPrice(parsed.priceText)
      const variantId = parsed.variantId || undefined
      const productId = parsed.productId || variantId || extractSlugId(url)

      const cardTextLower = card.text().toLowerCase()
      const hasSoldOut =
        cardTextLower.includes('hết hàng') ||
        cardTextLower.includes('sold out') ||
        card.find('.sold-out, .out-of-stock').length > 0
      const inStock = !hasSoldOut && (parsed.canAddToCart || priceVnd > 0)

      const imageUrl = normalizeImageUrl(parsed.imageSrc, baseUrl)

      seenUrls.add(url)
      results.push({
        shop,
        productId,
        ...(variantId ? { variantId } : {}),
        title: parsed.title,
        url,
        priceVnd,
        inStock,
        stockCount: null,
        packSize: parsePackSize(parsed.title),
        ...(imageUrl ? { imageUrl } : {})
      })
    })

    return results
  }

  return {
    shop,
    displayName: profile.displayName,
    baseUrl,
    cartUrl: `${baseUrl}/cart`,
    checkoutUrl: `${baseUrl}/checkout`,

    async search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]> {
      const trimmed = query.trim()
      if (!trimmed) return []
      const html = await fetchSearchHtml(`${baseUrl}${profile.searchPath(trimmed)}`, signal)
      return parseSearchHtml(html)
    },

    parseSearchHtml,

    async checkLogin(ctx: CartActionContext): Promise<boolean> {
      await ensureShopOrigin(ctx, baseUrl)
      const g = `window[${JSON.stringify(profile.customerGlobal)}]`
      const script = `(() => {
      const hasLogout = Boolean(document.querySelector('a[href*="/account/logout"]'));
      const hasCustomer = Boolean(${g} && ${g}.customer && ${g}.customer.id);
      return hasLogout || hasCustomer;
    })()`
      const result = await ctx.executeJs<boolean>(script)
      return Boolean(result)
    },

    async clearCart(ctx: CartActionContext): Promise<void> {
      await ensureShopOrigin(ctx, baseUrl)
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
        throw new Error(`${shop} clearCart failed: ${result?.error ?? 'Unknown error'}`)
      }
    },

    async addToCart(
      ctx: CartActionContext,
      product: ProductCandidate,
      quantity: number
    ): Promise<void> {
      const qty = Math.max(1, Math.floor(quantity))
      await ensureShopOrigin(ctx, baseUrl)

      const productPath = new URL(product.url, baseUrl).pathname
      const script = `(async () => {
      try {
        let variantId = ${JSON.stringify(product.variantId ?? '')};
        if (!variantId) {
          const metaRes = await fetch(${JSON.stringify(`${productPath}${profile.productJsonSuffix}`)}, {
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
        const body = new URLSearchParams({ ${JSON.stringify(profile.addToCartVariantField)}: variantId, quantity: String(${qty}) });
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
          `${shop} addToCart failed for "${product.title}": ${result?.error ?? 'Unknown error'}`
        )
      }
    }
  }
}
