import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { CheckCircleIcon } from './icons'

const VISIBLE_MS = 4000

/** A short "that worked" message that goes away by itself. */
export function Toast({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [onDone])

  return (
    <div className="toast" role="status">
      <CheckCircleIcon />
      {children}
    </div>
  )
}
