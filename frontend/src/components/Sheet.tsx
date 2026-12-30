import type { ReactNode } from 'react'
import './Sheet.css'

interface SheetProps {
  title: string
  /** What went wrong with what the panel does. It stays open, so it can be tried again. */
  error?: string | null
  /** Closes the panel on a tap beside it. Left out while that would lose something. */
  onTapBeside?: () => void
  children: ReactNode
}

/** A panel that slides up over the card on a phone. */
export function Sheet({ title, error, onTapBeside, children }: SheetProps) {
  return (
    <div
      className="overlay overlay--sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) onTapBeside?.()
      }}
    >
      <section role="dialog" aria-label={title} className="dialog sheet">
        <h2>{title}</h2>
        {error && (
          <div className="alert alert--danger" role="alert">
            <p>{error}</p>
          </div>
        )}
        {children}
      </section>
    </div>
  )
}
