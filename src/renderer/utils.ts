import type { BomRow, MatchStatus, PushStatus, ShopId } from '../shared/types'

export const SHOP_META: Record<
  ShopId,
  {
    id: ShopId
    shortName: string
    fullName: string
    domain: string
  }
> = {
  thegioiic: {
    id: 'thegioiic',
    shortName: 'TheGioiIC',
    fullName: 'TheGioiIC',
    domain: 'thegioiic.com'
  },
  icdayroi: {
    id: 'icdayroi',
    shortName: 'ICDayRoi',
    fullName: 'ICDayRoi',
    domain: 'icdayroi.com'
  },
  tuyetnga: {
    id: 'tuyetnga',
    shortName: 'Tuyết Nga',
    fullName: 'Điện Tử Tuyết Nga',
    domain: 'dientutuyetnga.com'
  }
}

export const MATCH_STATUS_LABEL: Record<MatchStatus, string> = {
  pending: 'Chờ tìm',
  exact: 'Khớp chắc chắn',
  needs_confirmation: 'Cần xác nhận',
  unmatched: 'Không tìm thấy'
}

export const PUSH_STATUS_LABEL: Record<PushStatus, string> = {
  unpushed: 'Chưa đổ',
  pushed: 'Đã đổ',
  modified: 'Đã sửa',
  failed: 'Lỗi'
}

const vndFormatter = new Intl.NumberFormat('vi-VN')

export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) return '0 đ'
  return `${vndFormatter.format(Math.round(amount))} đ`
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function createManualBomRow(query: string, qty: number): BomRow {
  const trimmed = query.trim()
  const safeQty = Math.max(1, Math.floor(Number.isFinite(qty) ? qty : 1))
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  return {
    id,
    designator: '',
    rawName: '',
    value: '',
    footprint: '',
    mpn: '',
    query: trimmed,
    bomQty: safeQty,
    packSize: 1,
    orderQty: safeQty,
    matchStatus: 'pending',
    selectedProduct: null,
    candidatesByShop: {},
    pushStatus: 'unpushed',
    confirmedByUser: false
  }
}

/** Mirrors the cart-sync gate: only exact matches or user-confirmed rows may reach the web cart. */
export function passesPushGate(row: BomRow): boolean {
  return Boolean(row.selectedProduct) && (row.matchStatus === 'exact' || row.confirmedByUser)
}

/**
 * Rows the next cart sync will actually add: past the gate, and not already pushed
 * (cart-sync skips pushed rows unless the old cart is cleared first).
 */
export function isRowReadyToPush(
  row: BomRow,
  options: { clearExistingCart?: boolean } = {}
): boolean {
  // Options object (not a boolean) so `rows.filter(isRowReadyToPush)` cannot pass the index.
  const clearExistingCart = typeof options === 'object' && options?.clearExistingCart === true
  return passesPushGate(row) && (clearExistingCart || row.pushStatus !== 'pushed')
}

export const SYNC_PROGRESS_LABEL: Record<string, string> = {
  pushing: 'Đang thêm vào giỏ',
  pushed: 'Đã thêm',
  failed: 'Lỗi',
  blocked_unconfirmed: 'Bị chặn',
  skipped_pushed: 'Bỏ qua (đã đổ)'
}

export function formatPackRule(
  packSize: number,
  minOrderQty?: number,
  orderStep?: number,
  singleLabel = '1'
): string {
  if (packSize > 1) return `${packSize}/gói`
  if (minOrderQty || orderStep) {
    const step = orderStep && orderStep > 1 ? ` (+${orderStep})` : ''
    return `≥${minOrderQty ?? 1}${step}`
  }
  return singleLabel
}
