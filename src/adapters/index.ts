import { DEFAULT_SHOP_PRIORITY, type ShopId } from '../shared/types'
import { icdayroiAdapter } from './icdayroi'
import { thegioiicAdapter } from './thegioiic'
import { tuyetngaAdapter } from './tuyetnga'
import type { ShopAdapter } from './types'

const ADAPTERS: Record<ShopId, ShopAdapter> = {
  thegioiic: thegioiicAdapter,
  icdayroi: icdayroiAdapter,
  tuyetnga: tuyetngaAdapter
}

export function getShopAdapter(shop: ShopId): ShopAdapter {
  return ADAPTERS[shop]
}

export function getAllShopAdapters(): ShopAdapter[] {
  return DEFAULT_SHOP_PRIORITY.map((shop) => ADAPTERS[shop])
}

export { icdayroiAdapter, thegioiicAdapter, tuyetngaAdapter }
export type { CartActionContext, ShopAdapter } from './types'
