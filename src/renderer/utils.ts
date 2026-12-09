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
    rawName: trimmed,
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
