import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import type { OrderLineDetail } from './ordersApi'

interface PickTopLineProps {
  /** The customer, or the order's number when there is no name. */
  name: string
  /** How far the pick is. The final review has its own count, and shows none here. */
  progress: {
    lines: OrderLineDetail[]
    currentLineId: number
    pulled: number
    total: number
  } | null
  onOpenPanel: () => void
}

/** More segments than this are too narrow to read, so a bigger order gets one plain bar. */
const MOST_SEGMENTS = 12

/** Whose order this is and how much of it is pulled, on a phone (027). */
export function PickTopLine({ name, progress, onOpenPanel }: PickTopLineProps) {
  return (
    <header>
      <div className="pick-top">
        <Link to="/" className="btn btn--quiet btn--icon" aria-label="Home">
          ‹
        </Link>
        <div className="pick-top__who">
          <p>{name}</p>
          {progress && (
            <p className="pick-top__count">
              <b>{`${progress.pulled} of ${progress.total}`}</b>
              {progress.total === 1 ? ' card pulled' : ' cards pulled'}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn btn--quiet btn--icon"
          aria-label="Order details"
          onClick={onOpenPanel}
        >
          ⋯
        </button>
      </div>
      {progress &&
        (progress.lines.length <= MOST_SEGMENTS ? (
          <ol className="pick-segments" aria-label="Cards in this order">
            {progress.lines.map((line) => (
              <li
                key={line.id}
                data-outcome={line.pickOutcome ?? undefined}
                aria-current={line.id === progress.currentLineId || undefined}
              />
            ))}
          </ol>
        ) : (
          <div
            className="progress"
            role="progressbar"
            aria-valuenow={progress.pulled}
            aria-valuemax={progress.total}
            aria-label={`${progress.pulled} of ${countOf(progress.total, 'card')} pulled`}
          >
            <div
              className="progress__fill"
              style={{ width: `${(progress.pulled / progress.total) * 100}%` }}
            />
          </div>
        ))}
    </header>
  )
}
