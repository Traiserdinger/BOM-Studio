import { parsePackSize } from '../core/query-normalizer'
import type { ProductCandidate } from '../shared/types'
import {
  ensureShopOrigin,
  fetchSearchHtml,
  toAbsoluteUrl,
  type CartActionContext,
  type ScriptActionResult,
  type ShopAdapter
} from './types'

const BASE_URL = 'https://www.thegioiic.com'
const API_BASE_URL = 'https://api.thegioiic.com/v1'
const FILE_BASE_URL = 'https://file.thegioiic.com'

interface TheGioiIcRawProduct {
  id?: number | string
  name?: string
  slug?: string
  price?: number | string
  prices?: Array<{ price?: number | string; quantity?: number }>
  inventory?: number | null
  image_id?: number | string | null
  minimum_order_quantity?: number | string | null
  multiples?: number | string | null
}

interface JsonLdListItem {
  item?: {
    '@id'?: string
    name?: string
    image?: string
    offers?: {
      price?: number | string
      availability?: string
    }
  }
}

function extractNextFlightChunks(html: string): string[] {
  const chunks: string[] = []
  const re = /self\.__next_f\.push\(\[\s*1\s*,\s*("(?:\\.|[^"\\])*")\s*\]\)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(html)) !== null) {
    try {
      const decoded = JSON.parse(match[1])
      if (typeof decoded === 'string') {
        chunks.push(decoded)
      }
    } catch {
      // Ignore malformed chunk
    }
  }
  return chunks
}

function extractBalancedJsonObject(source: string, openBraceIndex: number): string | null {
  if (source[openBraceIndex] !== '{') return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = openBraceIndex; i < source.length; i++) {
    const ch = source[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) {
        return source.slice(openBraceIndex, i + 1)
      }
    }
  }
  return null
}

function parseServerProductCards(chunks: string[]): ProductCandidate[] {
  const results: ProductCandidate[] = []
  const seenIds = new Set<string>()
  const marker = '"server-product-card-'

  for (const chunk of chunks) {
    let pos = 0
    while (true) {
      const markerIdx = chunk.indexOf(marker, pos)
      if (markerIdx === -1) break
      const productKeyIdx = chunk.indexOf('"product":{', markerIdx)
      if (productKeyIdx === -1) break

      const braceStart = productKeyIdx + '"product":'.length
      const jsonText = extractBalancedJsonObject(chunk, braceStart)
      pos = braceStart + 1
      if (!jsonText) continue

      let raw: TheGioiIcRawProduct
      try {
        raw = JSON.parse(jsonText) as TheGioiIcRawProduct
      } catch {
        continue
      }

      const productId = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : ''
      const title = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim() : ''
      if (!productId || !title || seenIds.has(productId)) continue

      const rawPrice = raw.price ?? raw.prices?.[0]?.price ?? 0
      const numericPrice = typeof rawPrice === 'number' ? rawPrice : Number(rawPrice)
      const priceVnd = Number.isFinite(numericPrice) && numericPrice > 0 ? Math.round(numericPrice) : 0

      const stockCount =
        typeof raw.inventory === 'number' && Number.isFinite(raw.inventory) ? raw.inventory : null
      const inStock = stockCount !== null ? stockCount > 0 : true

      const slugPath = raw.slug ? `/${raw.slug.replace(/^\/+/, '')}` : `/san-pham/${productId}`
      const url = toAbsoluteUrl(slugPath, BASE_URL) ?? `${BASE_URL}/san-pham/${productId}`

      const imageUrl =
        raw.image_id !== undefined && raw.image_id !== null && String(raw.image_id).trim() !== ''
          ? `${FILE_BASE_URL}/upload/large/${raw.image_id}.jpg`
          : undefined

      const rawMin = Number(raw.minimum_order_quantity)
      const minOrderQty = Number.isFinite(rawMin) && rawMin > 1 ? Math.floor(rawMin) : undefined
      const rawStep = Number(raw.multiples)
      const orderStep = Number.isFinite(rawStep) && rawStep > 1 ? Math.floor(rawStep) : undefined

      seenIds.add(productId)
      results.push({
        shop: 'thegioiic',
        productId,
        title,
        url,
        priceVnd,
        inStock,
        stockCount,
        packSize: parsePackSize(title),
        ...(minOrderQty ? { minOrderQty } : {}),
        ...(orderStep ? { orderStep } : {}),
        ...(imageUrl ? { imageUrl } : {})
      })
    }
  }

  return results
}

function parseJsonLdFallback(chunks: string[], html: string): ProductCandidate[] {
  const candidates: string[] = [...chunks]
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let m: RegExpExecArray | null
  while ((m = ldRe.exec(html)) !== null) {
    candidates.push(m[1])
  }

  const results: ProductCandidate[] = []
  const seenIds = new Set<string>()

  for (const text of candidates) {
    const idx = text.indexOf('"SearchResultsPage"')
    if (idx === -1) continue
    const startBrace = text.lastIndexOf('{', idx)
    if (startBrace === -1) continue
    const jsonText = extractBalancedJsonObject(text, startBrace)
    if (!jsonText) continue

    try {
      const data = JSON.parse(jsonText) as {
        mainEntity?: { itemListElement?: JsonLdListItem[] }
      }
      const items = data.mainEntity?.itemListElement ?? []
      for (const entry of items) {
        const item = entry.item
        if (!item?.name) continue
        const rawUrl = item['@id'] || ''
        const url = toAbsoluteUrl(rawUrl, BASE_URL)
        if (!url) continue
        const idMatch = url.match(/\/san-pham\/(\d+)/)
        const productId = idMatch?.[1] || url.split('/').pop() || ''
        if (!productId || seenIds.has(productId)) continue

        const numericPrice = Number(item.offers?.price ?? 0)
        const priceVnd = Number.isFinite(numericPrice) && numericPrice > 0 ? Math.round(numericPrice) : 0
        const inStock = item.offers?.availability
          ? item.offers.availability.toLowerCase().includes('instock')
          : true

        const title = item.name.replace(/\s+/g, ' ').trim()
        const imageUrl = item.image ? toAbsoluteUrl(item.image, BASE_URL) ?? undefined : undefined

        seenIds.add(productId)
        results.push({
          shop: 'thegioiic',
          productId,
          title,
          url,
          priceVnd,
          inStock,
          stockCount: null,
          packSize: parsePackSize(title),
          ...(imageUrl ? { imageUrl } : {})
        })
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return results
}

export const thegioiicAdapter: ShopAdapter = {
  shop: 'thegioiic',
  displayName: 'TheGioiIC',
  baseUrl: BASE_URL,
  cartUrl: `${BASE_URL}/gio-hang`,
  checkoutUrl: `${BASE_URL}/thanh-toan`,

  async search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]> {
    const trimmed = query.trim()
    if (!trimmed) return []
    const url = `${BASE_URL}/tim-kiem?q=${encodeURIComponent(trimmed)}`
    const html = await fetchSearchHtml(url, signal)
    return this.parseSearchHtml(html)
  },

  parseSearchHtml(html: string): ProductCandidate[] {
    const chunks = extractNextFlightChunks(html)
    const fromCards = parseServerProductCards(chunks)
    if (fromCards.length > 0) return fromCards
    return parseJsonLdFallback(chunks, html)
  },

  async checkLogin(ctx: CartActionContext): Promise<boolean> {
    await ensureShopOrigin(ctx, BASE_URL)
    const script = `(() => {
      try {
        const token = localStorage.getItem('token');
        return Boolean(token && token.trim().length > 0);
      } catch {
        return false;
      }
    })()`
    const result = await ctx.executeJs<boolean>(script)
    return Boolean(result)
  },

  async clearCart(ctx: CartActionContext): Promise<void> {
    await ensureShopOrigin(ctx, BASE_URL)
    const script = `(async () => {
      try {
        const token = (localStorage.getItem('token') || '').trim();
        if (!token) {
          return { ok: false, error: 'Not logged in to TheGioiIC (missing auth token)' };
        }
        const headers = {
          'Authorization': 'Bearer ' + token,
          'Accept': '*/*'
        };
        const listRes = await fetch(${JSON.stringify(`${API_BASE_URL}/carts/settings?locale=vi`)}, {
          method: 'GET',
          headers
        });
        if (!listRes.ok) {
          return { ok: false, error: 'HTTP ' + listRes.status + ' loading cart' };
        }
        const payload = await listRes.json();
        const data = payload?.data ?? payload;
        const items = Array.isArray(data?.cart_items)
          ? data.cart_items
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data)
              ? data
              : [];
        for (const item of items) {
          const id = item?.id;
          if (id === undefined || id === null) continue;
          const delRes = await fetch(${JSON.stringify(`${API_BASE_URL}/carts/`)} + encodeURIComponent(String(id)) + '?locale=vi', {
            method: 'DELETE',
            headers
          });
          if (!delRes.ok) {
            return { ok: false, error: 'HTTP ' + delRes.status + ' deleting cart item ' + id };
          }
        }
        return { ok: true, deleted: items.length };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    })()`
    const result = await ctx.executeJs<ScriptActionResult>(script)
    if (!result?.ok) {
      throw new Error(`thegioiic clearCart failed: ${result?.error ?? 'Unknown error'}`)
    }
  },

  async addToCart(
    ctx: CartActionContext,
    product: ProductCandidate,
    quantity: number
  ): Promise<void> {
    const qty = Math.max(1, Math.floor(quantity))
    const numericId = Number(product.productId)
    if (!Number.isFinite(numericId) || numericId <= 0) {
      throw new Error(`thegioiic addToCart requires a numeric productId, got "${product.productId}"`)
    }

    await ensureShopOrigin(ctx, BASE_URL)
    const script = `(async () => {
      try {
        const token = (localStorage.getItem('token') || '').trim();
        if (!token) {
          return { ok: false, error: 'Not logged in to TheGioiIC (missing auth token)' };
        }
        const res = await fetch(${JSON.stringify(`${API_BASE_URL}/carts/add?locale=vi`)}, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': '*/*',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify({ product_id: ${numericId}, quantity: ${qty} })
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
        `thegioiic addToCart failed for "${product.title}": ${result?.error ?? 'Unknown error'}`
      )
    }
  }
}
