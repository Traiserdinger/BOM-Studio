import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { BomRow, LearnedMapping, SavedBom } from '../../shared/types'
import { useDialog } from '../hooks/useDialog'
import { formatDateTime, SHOP_META } from '../utils'
import { BusyLabel } from './BusyLabel'

interface HistoryAndMappingsModalProps {
  currentRows: BomRow[]
  onClose: () => void
  onLoadSavedBom: (bom: SavedBom, refreshPrices: boolean) => void
}

type ModalTab = 'history' | 'mappings' | 'settings'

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
  const [enableWebLookup, setEnableWebLookup] = useState(true)
  const [geminiApiKey, setGeminiApiKey] = useState('')
  const [showGeminiKey, setShowGeminiKey] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const armTimerRef = useRef<number | null>(null)
  // Two-step delete: first click arms the button, a second click within 3s deletes.
  const [armedDeleteKey, setArmedDeleteKey] = useState<string | null>(null)
  useDialog(dialogRef, onClose)

  const armOrRun = (key: string, run: () => void): void => {
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current)
      armTimerRef.current = null
    }
    if (armedDeleteKey === key) {
      setArmedDeleteKey(null)
      run()
      return
    }
    setArmedDeleteKey(key)
    armTimerRef.current = window.setTimeout(() => {
      setArmedDeleteKey(null)
      armTimerRef.current = null
    }, 3000)
  }

  const showSettingsFeedback = (message: string): void => {
    setSettingsFeedback(message)
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setSettingsFeedback(null)
      feedbackTimerRef.current = null
    }, 3500)
  }

  const fetchData = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const [boms, learnedMap, enrichmentSettings] = await Promise.all([
        window.bomApi.listSavedBoms(),
        window.bomApi.loadLearnedMappings(),
        window.bomApi.getEnrichmentSettings()
      ])
      setSavedBoms(boms)
      const list = Object.values(learnedMap).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      )
      setMappings(list)
      setEnableWebLookup(enrichmentSettings.enableWebLookup)
      setGeminiApiKey(enrichmentSettings.geminiApiKey)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu lưu trữ')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchData()
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
      if (armTimerRef.current !== null) {
        window.clearTimeout(armTimerRef.current)
      }
    }
  }, [])

  const handleSaveCurrentBom = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = saveName.trim()
    if (!trimmed || currentRows.length === 0 || saving) return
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

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (savingSettings) return
    setSavingSettings(true)
    setError(null)
    try {
      const saved = await window.bomApi.saveEnrichmentSettings({
        enableWebLookup,
        geminiApiKey: geminiApiKey.trim()
      })
      setEnableWebLookup(saved.enableWebLookup)
      setGeminiApiKey(saved.geminiApiKey)
      showSettingsFeedback('Đã lưu cài đặt tra cứu.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cài đặt tra cứu')
    } finally {
      setSavingSettings(false)
    }
  }

  const handleClearEnrichmentCache = async (): Promise<void> => {
    setClearingCache(true)
    setError(null)
    try {
      await window.bomApi.clearEnrichmentCache()
      showSettingsFeedback('Đã xóa cache tra cứu MPN.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa cache tra cứu MPN')
    } finally {
      setClearingCache(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className="modal modal--wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
        tabIndex={-1}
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
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            className={`modal-tab ${activeTab === 'settings' ? 'modal-tab--active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            Cài đặt tra cứu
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
                  data-autofocus
                />
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={!saving && (!saveName.trim() || currentRows.length === 0)}
                  aria-busy={saving}
                >
                  <BusyLabel
                    busy={saving}
                    idle={`Lưu BOM hiện tại (${currentRows.length} mục)`}
                    busyText="Đang lưu…"
                  />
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
                          className={`btn btn--ghost btn--danger-text btn--xs ${
                            armedDeleteKey === `bom:${bom.id}` ? 'btn--armed' : ''
                          }`}
                          onClick={() =>
                            armOrRun(`bom:${bom.id}`, () => void handleDeleteSavedBom(bom.id))
                          }
                          aria-label={
                            armedDeleteKey === `bom:${bom.id}`
                              ? `Bấm lần nữa để xóa vĩnh viễn BOM ${bom.name}`
                              : `Xóa BOM ${bom.name}`
                          }
                        >
                          {armedDeleteKey === `bom:${bom.id}` ? 'Bấm lần nữa để xóa' : 'Xóa'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'mappings' ? (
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
                            className={`btn btn--ghost btn--danger-text btn--xs ${
                              armedDeleteKey === `map:${item.normalizedKey}` ? 'btn--armed' : ''
                            }`}
                            onClick={() =>
                              armOrRun(
                                `map:${item.normalizedKey}`,
                                () => void handleDeleteMapping(item.normalizedKey)
                              )
                            }
                          >
                            {armedDeleteKey === `map:${item.normalizedKey}`
                              ? 'Bấm lần nữa để xóa'
                              : 'Xóa'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <form
              className="settings-tab"
              onSubmit={(e) => void handleSaveSettings(e)}
            >
              {settingsFeedback && (
                <div className="alert alert--success" role="status">
                  {settingsFeedback}
                </div>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={enableWebLookup}
                  disabled={loading || savingSettings}
                  onChange={(e) => setEnableWebLookup(e.target.checked)}
                />
                <span>Tự động tra cứu web công khai (khi thiếu kích thước/điện áp)</span>
              </label>

              <div className="form-field">
                <label className="form-field__label" htmlFor="gemini-api-key-input">
                  Gemini API Key (tùy chọn — giúp dịch mã MPN/connector khó chuẩn hơn)
                </label>
                <div className="settings-secret-row">
                  <input
                    id="gemini-api-key-input"
                    type={showGeminiKey ? 'text' : 'password'}
                    className="input"
                    placeholder="AIza..."
                    value={geminiApiKey}
                    disabled={loading || savingSettings}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    onClick={() => setShowGeminiKey((prev) => !prev)}
                    disabled={loading || savingSettings}
                  >
                    {showGeminiKey ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
                <span className="form-field__hint">
                  Key được lưu cục bộ trên máy. Nếu để trống, ứng dụng ưu tiên bộ giải mã
                  offline và tra cứu web công khai (khi bật).
                </span>
              </div>

              <div className="settings-actions">
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={loading || clearingCache}
                  aria-busy={savingSettings}
                >
                  <BusyLabel busy={savingSettings} idle="Lưu cài đặt" busyText="Đang lưu…" />
                </button>
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => {
                    if (!clearingCache) void handleClearEnrichmentCache()
                  }}
                  disabled={loading || savingSettings}
                  aria-busy={clearingCache}
                >
                  <BusyLabel
                    busy={clearingCache}
                    idle="Xóa cache tra cứu MPN"
                    busyText="Đang xóa cache…"
                  />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
