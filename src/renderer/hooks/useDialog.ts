import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Shared dialog behaviour: Escape closes, focus moves into the dialog on open
 * (preferring [data-autofocus]), Tab stays inside, and focus returns to the
 * element that opened it when the dialog closes.
 */
export function useDialog(
  ref: RefObject<HTMLElement>,
  onClose: () => void,
  active = true
): void {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!active) return
    const node = ref.current
    if (!node) return

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const initial =
      node.querySelector<HTMLElement>('[data-autofocus]:not([disabled])') ??
      node.querySelector<HTMLElement>(FOCUSABLE)
    ;(initial ?? node).focus()

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null
      )
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (opener && opener.isConnected) opener.focus()
    }
  }, [active, ref])
}
