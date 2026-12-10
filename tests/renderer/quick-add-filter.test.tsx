// @vitest-environment jsdom
// Regression (QA 2026-12-10): quick add must not be hidden by an active status filter.
// QA repros for fe95093 (minimal UI pass). Each test asserts intended behaviour.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/renderer/App'
import type { BomApi, BomRow, ProductCandidate } from '../../src/shared/types'

const product = (id: string): ProductCandidate => ({
  shop: 'thegioiic', productId: id, title: `Prod ${id}`, url: `https://x/${id}`,
  priceVnd: 1000, inStock: true, stockCount: 100, packSize: 1
})
const row = (id: string, over: Partial<BomRow> = {}): BomRow => ({
  id, designator: `R${id}`, rawName: '', value: '10k', footprint: '0603', mpn: '',
  query: `q${id}`, bomQty: 10, packSize: 1, orderQty: 10, matchStatus: 'exact',
  selectedProduct: product(`p${id}`), candidatesByShop: {}, pushStatus: 'unpushed',
  confirmedByUser: false, ...over
})
let api: BomApi
async function boot(initial: BomRow[]) {
  api = {
    importFile: vi.fn(), parseWithMapping: vi.fn(), searchAll: vi.fn(),
    searchRow: vi.fn(() => new Promise(() => {})), // keep the new row searching
    searchShopCandidates: vi.fn(async () => []), loadWorkspace: vi.fn(async () => initial),
    saveWorkspace: vi.fn(async () => undefined), listSavedBoms: vi.fn(async () => []),
    loadLearnedMappings: vi.fn(async () => ({})), upsertLearnedMapping: vi.fn(async () => undefined),
    switchTab: vi.fn(async () => undefined),
    checkLogins: vi.fn(async () => ({ thegioiic: true, icdayroi: true, tuyetnga: true })),
    syncCarts: vi.fn(), onCartSyncProgress: vi.fn(() => () => undefined)
  } as unknown as BomApi
  ;(window as unknown as { bomApi: BomApi }).bomApi = api
  render(<App />)
  await act(async () => { await Promise.resolve() })
  await screen.findAllByText(/R1/)
}
const quickAdd = async (text: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Từ khóa linh kiện thêm nhanh' }), { target: { value: text } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Thêm & Tìm/ })) })
}
afterEach(() => cleanup())

describe('fe95093 quick add vs status filter', () => {
  it('NEW-1: a part added with Quick add is visible even when a status filter is on', async () => {
    await boot([row('1'), row('2', { matchStatus: 'unmatched', selectedProduct: null })])
    fireEvent.click(screen.getByRole('button', { name: /Không tìm thấy/ })) // filter = unmatched
    await quickAdd('SMBJ15A')
    // Expected: the new row shows (or the filter drops back to "Tất cả").
    expect(screen.queryAllByDisplayValue('SMBJ15A').length).toBeGreaterThan(0)
  })

  it('NEW-2: deleting every row one by one, then Quick add, does not hide the new row', async () => {
    await boot([row('1', { matchStatus: 'unmatched', selectedProduct: null })])
    fireEvent.click(screen.getByRole('button', { name: /Không tìm thấy/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Xóa dòng 1' }))
    await quickAdd('SMBJ15A') // QuickAdd in the empty state
    expect(screen.queryAllByDisplayValue('SMBJ15A').length).toBeGreaterThan(0)
  })
})
