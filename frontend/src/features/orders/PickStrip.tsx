import type { ReactNode } from 'react'

/** The line above the main button. It says one thing at a time: what went wrong, or what is next. */
export function PickStrip({ error, children }: { error?: string; children?: ReactNode }) {
  if (error === undefined) return <div className="pick-strip">{children}</div>
  return (
    <div className="pick-strip pick-strip--error" role="alert">
      <span>{error}</span>
      {children}
    </div>
  )
}
