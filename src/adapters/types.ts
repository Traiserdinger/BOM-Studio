import type { ProductCandidate, ShopId } from '../shared/types'

export interface CartActionContext {
  executeJs<T>(script: string): Promise<T>
  navigate(url: string): Promise<void>
  getUrl(): string
}

export interface ShopAdapter {
  shop: ShopId
  displayName: string
  baseUrl: string
  cartUrl: string
  checkoutUrl: string
  search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]>
  parseSearchHtml(html: string): ProductCandidate[]
  checkLogin(ctx: CartActionContext): Promise<boolean>
  clearCart(ctx: CartActionContext): Promise<void>
  addToCart(ctx: CartActionContext, product: ProductCandidate, quantity: number): Promise<void>
}

export interface ScriptActionResult {
  ok: boolean
  error?: string
}

export const DEFAULT_BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'
}

export async function fetchSearchHtml(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, {
    headers: DEFAULT_BROWSER_HEADERS,
    signal
  })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`)
  }
  return response.text()
}

export async function ensureShopOrigin(ctx: CartActionContext, baseUrl: string): Promise<void> {
  const targetOrigin = new URL(baseUrl).origin
  let currentOrigin = ''
  try {
    currentOrigin = new URL(ctx.getUrl()).origin
  } catch {
    currentOrigin = ''
  }
  if (currentOrigin !== targetOrigin) {
    await ctx.navigate(baseUrl)
  }
}

export function parseVndPrice(raw: string): number {
  const cleaned = raw.trim()
  if (!cleaned) return 0
  // Match the first numeric price group (e.g. "1.200₫", "4,000₫", "12 500 đ")
  const match = cleaned.match(/\d[\d.,\s]*/)
  if (!match) return 0
  const digits = match[0].replace(/[^\d]/g, '')
  if (!digits) return 0
  const parsed = Number.parseInt(digits, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function toAbsoluteUrl(href: string | undefined, baseUrl: string): string | null {
  if (!href) return null
  const trimmed = href.trim()
  if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('#')) {
    return null
  }
  try {
    return new URL(trimmed, baseUrl).toString()
  } catch {
    return null
  }
}

export function normalizeImageUrl(src: string | undefined, baseUrl: string): string | undefined {
  if (!src) return undefined
  const trimmed = src.trim()
  if (!trimmed || trimmed.startsWith('data:')) return undefined
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  return toAbsoluteUrl(trimmed, baseUrl) ?? undefined
}
