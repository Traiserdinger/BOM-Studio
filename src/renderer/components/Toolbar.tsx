import type { BomRow } from '../../shared/types'
import { passesPushGate } from '../utils'
import { BusyLabel } from './BusyLabel'

interface ToolbarProps {
  rows: BomRow[]
  isSearchingAll: boolean
  isImporting: boolean
  isLocked: boolean
  onImportFile: () => void
  onSearchAll: () => void
  onOpenHistory: () => void
  onClearAll: () => void
}

/** Page header in the admin style: one big title, a plain-language summary, actions on the right. */
export function Toolbar({
  rows,
  isSearchingAll,
  isImporting,
  isLocked,
  onImportFile,
  onSearchAll,
  onOpenHistory,
  onClearAll
}: ToolbarProps) {
  const rowCount = rows.length
  const settled = rows.filter(passesPushGate).length

  return (
    <header className="page-head" aria-label="Thanh công cụ BOM">
      <div className="page-head__titles">
        <h1 className="page-head__title">Soạn BOM</h1>
        <p className="page-head__subtitle tabular-nums">
          {rowCount === 0
            ? 'Chưa có linh kiện nào'
            : `${rowCount} linh kiện, ${settled} đã chốt sản phẩm`}
        </p>
      </div>

      <div className="page-head__actions">
        <button
          type="button"
          className="btn btn--ghost"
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
        {rowCount > 0 && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              if (!isSearchingAll) onSearchAll()
            }}
            disabled={isLocked && !isSearchingAll}
            aria-busy={isSearchingAll}
          >
            <BusyLabel
              busy={isSearchingAll}
              idle="Tìm toàn bộ BOM"
              busyText="Đang tìm toàn bộ…"
            />
          </button>
        )}
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => {
            if (!isImporting) onImportFile()
          }}
          disabled={isLocked}
          aria-busy={isImporting}
          title="Nạp file BOM .xlsx, .xls, .csv, .tsv hoặc .bom (OrCAD)"
        >
          <BusyLabel busy={isImporting} idle="Import BOM" busyText="Đang mở file…" />
        </button>
      </div>
    </header>
  )
}
