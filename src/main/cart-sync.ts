import type { CartActionContext, ShopAdapter } from '../adapters/types'
import {
  DEFAULT_SHOP_PRIORITY,
  type BomRow,
  type CartSyncOptions,
  type CartSyncProgress,
  type CartSyncReport,
  type CartSyncRowResult,
  type ShopId
} from '../shared/types'

export interface CartSyncDeps {
  getAdapter(shop: ShopId): ShopAdapter
  getContext(shop: ShopId): Promise<CartActionContext>
  onProgress?: (progress: CartSyncProgress) => void
}

function resolveTargetShops(rows: BomRow[], requestedShops?: ShopId[]): ShopId[] {
  if (requestedShops !== undefined) {
    return Array.from(new Set(requestedShops))
  }

  const shopsPresent = new Set<ShopId>()
  for (const row of rows) {
    if (row.selectedProduct) {
      shopsPresent.add(row.selectedProduct.shop)
    }
  }

  const ordered: ShopId[] = []
  for (const shop of DEFAULT_SHOP_PRIORITY) {
    if (shopsPresent.has(shop)) {
      ordered.push(shop)
    }
  }
  for (const shop of shopsPresent) {
    if (!ordered.includes(shop)) {
      ordered.push(shop)
    }
  }
  return ordered
}

export async function syncCartsToShops(
  rows: BomRow[],
  options: CartSyncOptions,
  deps: CartSyncDeps
): Promise<{ updatedRows: BomRow[]; report: CartSyncReport }> {
  const updatedRows: BomRow[] = rows.map((row) => ({ ...row }))
  const results: CartSyncRowResult[] = []
  const loginRequiredShops: ShopId[] = []
  const openedCheckoutShops: ShopId[] = []

  const targetShops = resolveTargetShops(updatedRows, options.shops)

  for (const shop of targetShops) {
    const queuedIndices: number[] = []

    for (let idx = 0; idx < updatedRows.length; idx += 1) {
      const row = updatedRows[idx]
      if (!row.selectedProduct || row.selectedProduct.shop !== shop) {
        continue
      }

      if (row.matchStatus !== 'exact' && !row.confirmedByUser) {
        results.push({
          rowId: row.id,
          shop,
          status: 'blocked_unconfirmed'
        })
        continue
      }

      if (!options.clearExistingCart && row.pushStatus === 'pushed') {
        results.push({
          rowId: row.id,
          shop,
          status: 'skipped_pushed'
        })
        continue
      }

      queuedIndices.push(idx)
    }

    if (queuedIndices.length === 0) {
      continue
    }

    const adapter = deps.getAdapter(shop)
    let ctx: CartActionContext

    try {
      ctx = await deps.getContext(shop)
      const loggedIn = await adapter.checkLogin(ctx)

      if (!loggedIn) {
        loginRequiredShops.push(shop)
        continue
      }

      if (options.clearExistingCart) {
        await adapter.clearCart(ctx)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      for (let i = 0; i < queuedIndices.length; i += 1) {
        const rowIdx = queuedIndices[i]
        const row = updatedRows[rowIdx]
        updatedRows[rowIdx] = {
          ...row,
          pushStatus: 'failed',
          pushError: message
        }
        results.push({
          rowId: row.id,
          shop,
          status: 'failed',
          error: message
        })
        deps.onProgress?.({
          shop,
          rowId: row.id,
          index: i + 1,
          total: queuedIndices.length,
          status: 'failed'
        })
      }
      continue
    }

    let pushedCount = 0

    for (let i = 0; i < queuedIndices.length; i += 1) {
      const rowIdx = queuedIndices[i]
      const row = updatedRows[rowIdx]
      const product = row.selectedProduct
      if (!product) continue

      deps.onProgress?.({
        shop,
        rowId: row.id,
        index: i + 1,
        total: queuedIndices.length,
        status: 'pushing'
      })

      try {
        await adapter.addToCart(ctx, product, row.orderQty)
        const nextRow: BomRow = {
          ...row,
          pushStatus: 'pushed'
        }
        delete nextRow.pushError
        updatedRows[rowIdx] = nextRow
        pushedCount += 1

        results.push({
          rowId: row.id,
          shop,
          status: 'pushed'
        })

        deps.onProgress?.({
          shop,
          rowId: row.id,
          index: i + 1,
          total: queuedIndices.length,
          status: 'pushed'
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        updatedRows[rowIdx] = {
          ...row,
          pushStatus: 'failed',
          pushError: message
        }

        results.push({
          rowId: row.id,
          shop,
          status: 'failed',
          error: message
        })

        deps.onProgress?.({
          shop,
          rowId: row.id,
          index: i + 1,
          total: queuedIndices.length,
          status: 'failed'
        })
      }
    }

    if (pushedCount >= 1) {
      try {
        await ctx.navigate(adapter.cartUrl)
        openedCheckoutShops.push(shop)
      } catch {
        // Preserve already-pushed rows even if post-push navigation fails
      }
    }
  }

  return {
    updatedRows,
    report: {
      results,
      loginRequiredShops,
      openedCheckoutShops
    }
  }
}
