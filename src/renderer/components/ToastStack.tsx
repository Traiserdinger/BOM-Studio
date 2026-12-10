import { useEffect, useState } from 'react'

export type ToastType = 'info' | 'success' | 'error'

export interface ToastAction {
  label: string
  onAction: () => void
}

export interface ToastItem {
  id: number
  type: ToastType
  message: string
  action?: ToastAction
}

interface ToastStackProps {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}

const AUTO_HIDE_MS = 4500
const AUTO_HIDE_WITH_ACTION_MS = 7000

function ToastView({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    // Errors stay until the user closes them; everything else hides itself.
    if (toast.type === 'error' || paused) return
    const timer = window.setTimeout(
      () => onDismiss(toast.id),
      toast.action ? AUTO_HIDE_WITH_ACTION_MS : AUTO_HIDE_MS
    )
    return () => window.clearTimeout(timer)
  }, [toast, paused, onDismiss])

  return (
    <div
      className={`toast toast--${toast.type}`}
      role={toast.type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast__dot" aria-hidden="true" />
      <span className="toast__message">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="btn btn--xs toast__action"
          onClick={() => {
            toast.action?.onAction()
            onDismiss(toast.id)
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        className="btn btn--xs toast__close"
        onClick={() => onDismiss(toast.id)}
        aria-label="Đóng thông báo"
      >
        ✕
      </button>
    </div>
  )
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <ToastView key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
