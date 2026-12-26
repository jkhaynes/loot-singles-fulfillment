import { useEffect, useState } from 'react'

const SLOW_AFTER_MS = 2000

/** `what` finishes the sentence "Loading …", such as "orders" or "this order". */
export function Loading({ what }: { what: string }) {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="stack" aria-busy="true">
      <p className="secondary">
        {isSlow ? `Still loading ${what}. The connection is slow.` : `Loading ${what}…`}
      </p>
      {[1, 2, 3].map((card) => (
        <div key={card} className="card stack">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ))}
    </div>
  )
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="alert alert--danger" role="alert">
      <p>Couldn't load {what}.</p>
      <p>Check the connection, then try again.</p>
      <div>
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    </div>
  )
}
