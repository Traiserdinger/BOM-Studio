import { useState, type FormEvent } from 'react'
import type { ColumnMapping } from '../../shared/types'

interface ColumnMappingModalProps {
  fileName: string
  headers: string[]
  rawRows: Record<string, string>[]
  initialMapping?: ColumnMapping
  isSubmitting: boolean
  onConfirm: (mapping: ColumnMapping) => void
  onCancel: () => void
}

const MAPPING_FIELDS: { key: keyof ColumnMapping; label: string; hint: string }[] = [
  { key: 'nameCol', label: 'Tên / Mô tả linh kiện', hint: 'VD: Comment, Description, Part' },
  { key: 'valueCol', label: 'Giá trị (Value)', hint: 'VD: 100nF, 10k' },
  { key: 'footprintCol', label: 'Kiểu chân (Footprint)', hint: 'VD: 0402, 0603, SOT-23' },
  { key: 'mpnCol', label: 'Mã linh kiện (MPN)', hint: 'VD: SMBJ15A, STM32F103' },
  { key: 'qtyCol', label: 'Số lượng (Quantity)', hint: 'VD: Qty, Quantity, SL' },
  { key: 'designatorCol', label: 'Ký hiệu (Designator)', hint: 'VD: C1, R1, U1' }
]

export function ColumnMappingModal({
  fileName,
  headers,
  rawRows,
  initialMapping,
  isSubmitting,
  onConfirm,
  onCancel
}: ColumnMappingModalProps) {
  const [mapping, setMapping] = useState<ColumnMapping>(() => ({
    nameCol: initialMapping?.nameCol,
    valueCol: initialMapping?.valueCol,
    footprintCol: initialMapping?.footprintCol,
    mpnCol: initialMapping?.mpnCol,
    qtyCol: initialMapping?.qtyCol,
    designatorCol: initialMapping?.designatorCol
  }))

  const hasAnyIdentifier = Boolean(
    mapping.nameCol || mapping.valueCol || mapping.mpnCol
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (!hasAnyIdentifier) return
    onConfirm(mapping)
  }

  const previewRows = rawRows.slice(0, 5)

  return (
    <div className="modal-backdrop" onClick={onCancel} role="presentation">
      <div
        className="modal modal--wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="col-map-title"
      >
        <div className="modal__header">
          <div>
            <h2 id="col-map-title" className="modal__title">
              Ghép cột file BOM
            </h2>
            <p className="modal__subtitle">
              File: <strong>{fileName}</strong> ({rawRows.length} dòng dữ liệu)
            </p>
          </div>
          <button
            type="button"
            className="btn btn--icon"
            onClick={onCancel}
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal__body">
            <p className="text-muted">
              Không thể tự nhận diện đầy đủ cấu trúc cột. Vui lòng chọn cột tương ứng (cần chọn
              ít nhất một cột <strong>Tên</strong>, <strong>Giá trị</strong> hoặc{' '}
              <strong>Mã MPN</strong>).
            </p>

            <div className="mapping-grid">
              {MAPPING_FIELDS.map((field) => (
                <label key={field.key} className="form-field">
                  <span className="form-field__label">{field.label}</span>
                  <select
                    className="select"
                    value={mapping[field.key] ?? ''}
                    onChange={(e) => {
                      const val = e.target.value || undefined
                      setMapping((prev) => ({ ...prev, [field.key]: val }))
                    }}
                  >
                    <option value="">(Không dùng)</option>
                    {headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                  <span className="form-field__hint">{field.hint}</span>
                </label>
              ))}
            </div>

            {previewRows.length > 0 && (
              <div className="preview-block">
                <div className="preview-block__title">Xem trước 5 dòng đầu</div>
                <div className="preview-table-wrap">
                  <table className="preview-table">
                    <thead>
                      <tr>
                        {headers.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, idx) => (
                        <tr key={idx}>
                          {headers.map((h) => (
                            <td key={h}>{row[h] ?? ''}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="modal__footer">
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              Hủy
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={!hasAnyIdentifier || isSubmitting}
            >
              {isSubmitting ? 'Đang xử lý...' : 'Áp dụng & Import'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
