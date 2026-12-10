interface BusyLabelProps {
  busy: boolean
  idle: string
  busyText: string
}

/**
 * Button content that swaps to a spinner + "-ing" label while busy,
 * keeping the button at its widest label so neighbours never shift.
 */
export function BusyLabel({ busy, idle, busyText }: BusyLabelProps) {
  return (
    <span className="busy-label">
      <span className="busy-label__text" aria-hidden={busy}>
        {idle}
      </span>
      <span className="busy-label__text busy-label__text--busy" aria-hidden={!busy}>
        <span className="spinner" aria-hidden="true" />
        {busyText}
      </span>
    </span>
  )
}
