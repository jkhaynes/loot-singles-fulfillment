import type { ReactNode } from 'react'

interface PickStripProps {
  error?: string
  /** A saved pick, which can still be taken back. */
  isDone?: boolean
  children?: ReactNode
}

/**
 * The line above the main button. It says one thing at a time: what went wrong, what was just
 * picked, or what is next.
 */
export function PickStrip({ error, isDone, children }: PickStripProps) {
  if (error !== undefined) {
    return (
      <div className="pick-strip pick-strip--error" role="alert">
        <span>{error}</span>
        {children}
      </div>
    )
  }
  if (isDone) {
    return (
      <div className="pick-strip pick-strip--done" role="status">
        {children}
      </div>
    )
  }
  return <div className="pick-strip">{children}</div>
}
