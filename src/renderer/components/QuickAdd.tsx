import { useState, type FormEvent } from 'react'

interface QuickAddProps {
  isLocked: boolean
  onQuickAdd: (query: string, qty: number) => void
}

/** One field to type a part, quantity beside it, Enter adds the row and searches it. */
export function QuickAdd({ isLocked, onQuickAdd }: QuickAddProps) {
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
    <form className="quick-add" onSubmit={handleSubmit}>
      <svg
        className="quick-add__icon"
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      <input
        type="text"
        className="quick-add__query"
        placeholder="Thêm linh kiện, VD: SMBJ15A"
        value={quickQuery}
        disabled={isLocked}
        onChange={(e) => setQuickQuery(e.target.value)}
        aria-label="Từ khóa linh kiện thêm nhanh"
      />
      <input
        type="number"
        className="quick-add__qty tabular-nums"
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
        className="btn btn--outline btn--sm"
        disabled={isLocked || !quickQuery.trim()}
      >
        Thêm &amp; Tìm
      </button>
    </form>
  )
}
