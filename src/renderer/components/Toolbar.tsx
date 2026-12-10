import { useState, type FormEvent } from 'react'
import { BusyLabel } from './BusyLabel'

interface ToolbarProps {
  rowCount: number
  isSearchingAll: boolean
  isImporting: boolean
  isLocked: boolean
  onImportFile: () => void
  onQuickAdd: (query: string, qty: number) => void
  onSearchAll: () => void
  onOpenHistory: () => void
  onClearAll: () => void
}

export function Toolbar({
  rowCount,
  isSearchingAll,
  isImporting,
  isLocked,
  onImportFile,
  onQuickAdd,
  onSearchAll,
  onOpenHistory,
  onClearAll
}: ToolbarProps) {
  const [quickQuery, setQuickQuery] = useState('')
  const [quickQty, setQuickQty] = useState('1')

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (isLocked) return
    const trimmed = quickQuery.trim()
    if (!trimmed) return
    const parsedQty = Number.parseInt(quickQty, 10)
    const safeQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1
    onQuickAdd(trimmed, safeQty)
    setQuickQuery('')
    setQuickQty('1')
  }

  return (
    <section className="toolbar" aria-label="Thanh công cụ BOM">
      <div className="toolbar__group">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            if (!isImporting) onImportFile()
          }}
          disabled={isLocked}
          aria-busy={isImporting}
          title="Nạp file BOM .xlsx, .xls, .csv, .tsv hoặc .bom (OrCAD)"
        >
          <BusyLabel busy={isImporting} idle="Import BOM" busyText="Đang mở file…" />
        </button>

        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => {
            if (!isSearchingAll) onSearchAll()
          }}
          disabled={rowCount === 0 || (isLocked && !isSearchingAll)}
          aria-busy={isSearchingAll}
        >
          <BusyLabel
            busy={isSearchingAll}
            idle="Tìm toàn bộ BOM"
            busyText="Đang tìm toàn bộ…"
          />
        </button>
      </div>

      <form className="toolbar__quick-add" onSubmit={handleSubmit}>
        <input
          type="text"
          className="input input--quick-query"
          placeholder="VD: 100nf 0402, SMBJ15A..."
          value={quickQuery}
          disabled={isLocked}
          onChange={(e) => setQuickQuery(e.target.value)}
          aria-label="Từ khóa linh kiện thêm nhanh"
        />
        <input
          type="number"
          className="input input--quick-qty"
          min={1}
          step={1}
          value={quickQty}
          disabled={isLocked}
          onChange={(e) => setQuickQty(e.target.value)}
          aria-label="Số lượng"
          title="Số lượng BOM"
        />
        <button
          type="submit"
          className="btn btn--accent"
          disabled={isLocked || !quickQuery.trim()}
        >
          Thêm &amp; Tìm
        </button>
      </form>

      <div className="toolbar__group toolbar__group--right">
        <button
          type="button"
          className="btn btn--outline"
          disabled={isLocked}
          onClick={onOpenHistory}
        >
          Lịch sử BOM &amp; Mapping
        </button>
        {rowCount > 0 && (
          <button
            type="button"
            className="btn btn--ghost btn--danger-text"
            disabled={isLocked}
            onClick={onClearAll}
            title="Xóa toàn bộ bảng BOM hiện tại (có thể hoàn tác)"
          >
            Xóa bảng
          </button>
        )}
      </div>
    </section>
  )
}
