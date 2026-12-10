// @vitest-environment jsdom
// Minimal-pass UI contract (written red-first against the design spec).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BomTable } from '../../src/renderer/components/BomTable'
import { CartSummaryPanel } from '../../src/renderer/components/CartSummaryPanel'
import type { BomRow, ProductCandidate } from '../../src/shared/types'

afterEach(() => cleanup())

const product = (over: Partial<ProductCandidate> = {}): ProductCandidate => ({
  shop: 'thegioiic',
  productId: 'p1',
  title: 'Tụ gốm 0402 100nF 50V',
  url: 'https://example.test/p1',
  priceVnd: 285,
  inStock: true,
  stockCount: 17350,
  packSize: 1,
  minOrderQty: 20,
  orderStep: 10,
  ...over
})

const row = (id: string, over: Partial<BomRow> = {}): BomRow => ({
  id,
  designator: `C${id}`,
  rawName: '100 nF 0402',
  value: '100 nF',
  footprint: '0402',
  mpn: '',
  query: '100 nF 0402',
  bomQty: 11,
  packSize: 1,
  orderQty: 20,
  matchStatus: 'exact',
  selectedProduct: product(),
  candidatesByShop: {},
  pushStatus: 'unpushed',
  confirmedByUser: false,
  ...over
})

function renderTable(rows: BomRow[], overrides: Partial<Parameters<typeof BomTable>[0]> = {}) {
  const props: Parameters<typeof BomTable>[0] = {
    rows,
    isLoading: false,
    searchingRowIds: new Set(),
    isTableLocked: false,
    activeDrawerRowId: null,
    statusFilter: 'all',
    onStatusFilterChange: vi.fn(),
    onQueryChange: vi.fn(),
    onSearchRow: vi.fn(),
    onBomQtyChange: vi.fn(),
    onOrderQtyChange: vi.fn(),
    onConfirmRow: vi.fn(),
    onOpenDrawer: vi.fn(),
    onDeleteRow: vi.fn(),
    onImportFile: vi.fn(),
    onOpenHistory: vi.fn(),
    onQuickAdd: vi.fn(),
    ...overrides
  }
  render(<BomTable {...props} />)
  return props
}

function renderPanel(rows: BomRow[]) {
  return render(
    <CartSummaryPanel
      rows={rows}
      loginStatus={{ thegioiic: true, icdayroi: false, tuyetnga: false }}
      clearExistingCart={false}
      isSyncing={false}
      progress={null}
      lastReport={null}
      onToggleClearExisting={vi.fn()}
      onSyncCarts={vi.fn()}
      onSwitchTab={vi.fn()}
      onDismissReport={vi.fn()}
      onFilterStatus={vi.fn()}
    />
  )
}

describe('minimal pass: hard rules', () => {
  it('1. keeps the top tab bar at exactly 48px for the WebContentsView overlay', () => {
    const css = readFileSync(join(__dirname, '../../src/renderer/styles.css'), 'utf-8')
    const block = css.match(/\.top-tab-bar\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(block).toMatch(/(^|\s)height:\s*48px/)
    expect(block).toMatch(/min-height:\s*48px/)
    expect(block).toMatch(/max-height:\s*48px/)
  })
})

describe('minimal pass: BOM table', () => {
  it('2. shows BOM qty and order qty in one column with the MOQ rule, order qty stays editable', () => {
    const props = renderTable([row('1')])
    const tr = screen.getByText('C1').closest('tr')!
    const qtyCell = tr.querySelector('.col-qty') as HTMLElement
    expect(qtyCell).not.toBeNull()
    expect(within(qtyCell).getByText('đặt')).toBeTruthy()
    expect(within(qtyCell).getByText('≥20 (+10)')).toBeTruthy()
    const order = within(qtyCell).getByLabelText('SL đặt dòng 1') as HTMLInputElement
    expect(order.value).toBe('20')
    fireEvent.change(order, { target: { value: '30' } })
    expect(props.onOrderQtyChange).toHaveBeenCalledWith('1', 30)
  })

  it('3. product cell reads "285 đ × 20 = 5.700 đ" without an inner card, and opens the drawer', () => {
    const props = renderTable([row('1')])
    const cell = screen.getByRole('button', { name: /Chọn \/ So sánh sản phẩm cho dòng 1/ })
    expect(cell.textContent).toMatch(/285\s*đ\s*×\s*20/)
    expect(cell.textContent).toMatch(/5\.700\s*đ/)
    expect(cell.querySelector('.product-cell__header, .shop-badge')).toBeNull()
    fireEvent.click(cell)
    expect(props.onOpenDrawer).toHaveBeenCalledWith('1')
  })

  it('4. the search button lives in the keyword field and Enter searches', () => {
    const props = renderTable([row('1')])
    const tr = screen.getByText('C1').closest('tr')!
    const field = tr.querySelector('.query-cell') as HTMLElement
    fireEvent.click(within(field).getByRole('button', { name: /^Tìm/ }))
    expect(props.onSearchRow).toHaveBeenCalledWith('1')
    fireEvent.keyDown(within(field).getByLabelText('Từ khóa tìm dòng 1'), { key: 'Enter' })
    expect(props.onSearchRow).toHaveBeenCalledTimes(2)
  })
})

describe('minimal pass: cart ledger', () => {
  it('5. a shop with no rows renders no button; a shop with ready rows renders exactly one', () => {
    renderPanel([row('1')])
    const rowsByShop = document.querySelectorAll('.shop-row')
    expect(rowsByShop).toHaveLength(3)
    expect(rowsByShop[0].querySelectorAll('button')).toHaveLength(1)
    expect(rowsByShop[1].querySelectorAll('button')).toHaveLength(0)
    expect(rowsByShop[2].querySelectorAll('button')).toHaveLength(0)
  })

  it('6. the push button counts only rows past the gate and not yet pushed', () => {
    renderPanel([
      row('1'),
      row('2', { matchStatus: 'needs_confirmation' }),
      row('3', { matchStatus: 'unmatched', selectedProduct: null }),
      row('4', { pushStatus: 'pushed' }),
      row('5', { matchStatus: 'needs_confirmation', confirmedByUser: true })
    ])
    expect(screen.getByRole('button', { name: /lên giỏ web/ }).textContent).toMatch(/Đổ 2 dòng/)
  })

  it('7. has no warning box and exactly one solid button', () => {
    const { container } = renderPanel([row('1'), row('2', { matchStatus: 'pending' })])
    expect(container.querySelector('.cart-note, .alert')).toBeNull()
    expect(container.querySelectorAll('.btn--primary')).toHaveLength(1)
  })
})
