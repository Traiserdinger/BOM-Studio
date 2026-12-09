import { useEffect, useState, type FormEvent } from 'react'
import type { BomRow, LearnedMapping, SavedBom } from '../../shared/types'
import { formatDateTime, SHOP_META } from '../utils'

interface HistoryAndMappingsModalProps {
  currentRows: BomRow[]
  onClose: () => void
  onLoadSavedBom: (bom: SavedBom, refreshPrices: boolean) => void
}

type ModalTab = 'history' | 'mappings'

export function HistoryAndMappingsModal({
  currentRows,
  onClose,
  onLoadSavedBom
}: HistoryAndMappingsModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('history')
  const [savedBoms, setSavedBoms] = useState<SavedBom[]>([])
  const [mappings, setMappings] = useState<LearnedMapping[]>([])
  const [loading, setLoading] = useState(true)
  const [saveName, setSaveName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchData = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const [boms, learnedMap] = await Promise.all([
        window.bomApi.listSavedBoms(),
        window.bomApi.loadLearnedMappings()
      ])
      setSavedBoms(boms)
      const list = Object.values(learnedMap).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      )
      setMappings(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu lưu trữ')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchData()
  }, [])

  const handleSaveCurrentBom = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = saveName.trim()
    if (!trimmed || currentRows.length === 0) return
    setSaving(true)
    setError(null)
    try {
      await window.bomApi.saveBomProject(trimmed, currentRows)
      setSaveName('')
      await fetchData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu BOM')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSavedBom = async (id: string): Promise<void> => {
    try {
      await window.bomApi.deleteSavedBom(id)
      setSavedBoms((prev) => prev.filter((item) => item.id !== id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa BOM')
    }
  }

  const handleDeleteMapping = async (normalizedKey: string): Promise<void> => {
    try {
      await window.bomApi.deleteLearnedMapping(normalizedKey)
      setMappings((prev) => prev.filter((item) => item.normalizedKey !== normalizedKey))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa mapping')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal modal--wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
      >
        <div className="modal__header">
          <h2 id="history-modal-title" className="modal__title">
            Lịch sử BOM &amp; Mapping đã học
          </h2>
          <button
            type="button"
            className="btn btn--icon"
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="modal__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`modal-tab ${activeTab === 'history' ? 'modal-tab--active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            BOM gần đây ({savedBoms.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mappings'}
            className={`modal-tab ${activeTab === 'mappings' ? 'modal-tab--active' : ''}`}
            onClick={() => setActiveTab('mappings')}
          >
            Mapping đã học ({mappings.length})
          </button>
        </div>

        <div className="modal__body">
          {error && <div className="alert alert--error">{error}</div>}

          {activeTab === 'history' ? (
            <div className="history-tab">
              <form className="save-bom-form" onSubmit={(e) => void handleSaveCurrentBom(e)}>
                <input
                  type="text"
                  className="input"
                  placeholder="Đặt tên BOM hiện tại (VD: Mạch nguồn 24V Rev2)..."
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  disabled={currentRows.length === 0 || saving}
                />
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={!saveName.trim() || currentRows.length === 0 || saving}
                >
                  {saving ? 'Đang lưu...' : `Lưu BOM hiện tại (${currentRows.length} mục)`}
                </button>
              </form>

              {loading ? (
                <div className="modal__empty">Đang tải danh sách BOM...</div>
              ) : savedBoms.length === 0 ? (
                <div className="modal__empty">Chưa có BOM nào được lưu.</div>
              ) : (
                <div className="saved-list">
                  {savedBoms.map((bom) => (
                    <div key={bom.id} className="saved-item">
                      <div className="saved-item__info">
                        <div className="saved-item__name">{bom.name}</div>
                        <div className="saved-item__meta">
                          <span>{bom.rows.length} linh kiện</span>
                          <span>·</span>
                          <span>Cập nhật: {formatDateTime(bom.updatedAt)}</span>
                        </div>
                      </div>
                      <div className="saved-item__actions">
                        <button
                          type="button"
                          className="btn btn--outline btn--xs"
                          onClick={() => onLoadSavedBom(bom, false)}
                        >
                          Mở lại
                        </button>
                        <button
                          type="button"
                          className="btn btn--primary btn--xs"
                          onClick={() => onLoadSavedBom(bom, true)}
                          title="Mở BOM và tự động tìm lại giá & tồn kho mới nhất"
                        >
                          Làm mới giá &amp; tồn kho
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--danger-text btn--xs"
                          onClick={() => void handleDeleteSavedBom(bom.id)}
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mappings-tab">
              {loading ? (
                <div className="modal__empty">Đang tải danh sách mapping...</div>
              ) : mappings.length === 0 ? (
                <div className="modal__empty">
                  Chưa có mapping nào được học. Khi bạn chọn hoặc xác nhận sản phẩm cho một dòng
                  BOM, ứng dụng sẽ tự động ghi nhớ để ưu tiên khớp ở lần sau.
                </div>
              ) : (
                <table className="mapping-table">
                  <thead>
                    <tr>
                      <th>Khóa chuẩn hóa</th>
                      <th>Shop</th>
                      <th>Sản phẩm đã nhớ</th>
                      <th>Quy cách</th>
                      <th>Cập nhật</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {mappings.map((item) => (
                      <tr key={item.normalizedKey}>
                        <td className="mono-cell">{item.normalizedKey}</td>
                        <td>
                          <span className={`shop-badge shop-badge--${item.shop}`}>
                            {SHOP_META[item.shop].shortName}
                          </span>
                        </td>
                        <td title={item.url}>{item.title}</td>
                        <td className="tabular-nums">
                          {item.packSize > 1 ? `${item.packSize}/gói` : '1'}
                        </td>
                        <td className="text-muted">{formatDateTime(item.updatedAt)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn--ghost btn--danger-text btn--xs"
                            onClick={() => void handleDeleteMapping(item.normalizedKey)}
                          >
                            Xóa
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
