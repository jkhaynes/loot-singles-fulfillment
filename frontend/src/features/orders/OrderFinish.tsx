import type { SetGroup } from './orderGrouping'
import { pickingIssueTypeLabel } from './ordersApi'
import type { OrderLineDetail } from './ordersApi'

/**
 * The final review, before an order is completed (016-mobile-picking, PRD §22).
 *
 * Card by card, a quantity mistake is invisible: the picker reads PULL 3, pulls what they
 * believe is three, and moves on. This is the first time the order is visible as a whole, and
 * deliberately without images — re-showing the artwork invites the same recognition they have
 * already made, while reading a name and a number forces a re-read.
 *
 * The headline is the point. It is the number of cards that should be in the picker's hand, so
 * it can be counted against the sleeve: a verification rather than a confirmation. The list
 * below is how a discrepancy gets found, not something anyone is expected to audit line by line.
 */

export interface OrderFinishProps {
  groups: SetGroup[]
  onReturnToLine: (lineId: number) => void
  /** Hand the order on, or just leave it. Finishing short is deliberate and still allowed. */
  onComplete: () => void
  onBackToCards: () => void
}

/** Physical cards the picker should be holding — what was pulled, not what was ordered. */
function pulledCardCount(groups: SetGroup[]): number {
  return groups
    .flatMap((group) => group.lines)
    .filter((line) => line.pickOutcome === 'picked')
    .reduce((total, line) => total + line.quantity, 0)
}

function statusOf(line: OrderLineDetail): 'picked' | 'issue' | 'open' {
  if (line.pickOutcome === 'picked') return 'picked'
  if (line.pickOutcome === 'hasIssue') return 'issue'
  return 'open'
}

export function OrderFinish({
  groups,
  onReturnToLine,
  onComplete,
  onBackToCards,
}: OrderFinishProps) {
  const lines = groups.flatMap((group) => group.lines)
  const cardsInHand = pulledCardCount(groups)
  const pickedProducts = lines.filter((line) => line.pickOutcome === 'picked').length
  const reported = lines.filter((line) => line.pickOutcome === 'hasIssue').length
  const open = lines.filter((line) => line.pickOutcome === null).length

  return (
    <section className="order-finish" aria-label="Final review">
      <div className="order-finish__headline">
        <h1 className="order-finish__title">Count the sleeve</h1>
        <p className="order-finish__count">{cardsInHand}</p>
        <p>{cardsInHand === 1 ? 'card should be in your hand' : 'cards should be in your hand'}</p>
        <p className="small secondary">
          {`${pickedProducts} ${pickedProducts === 1 ? 'product' : 'products'} pulled`}
          {reported > 0 && <span className="qty-high">{` · ${reported} reported`}</span>}
          {open > 0 && <span className="qty-high">{` · ${open} not looked at`}</span>}
        </p>
      </div>

      <div className="order-finish__boxes">
        {groups.map((group) => (
          <div key={`${group.game}\u0000${group.setName}`} className="stack">
            <h2>{group.setName}</h2>
            <ul className="rows">
              {group.lines.map((line) => {
                const status = statusOf(line)
                return (
                  <li key={line.id}>
                    <button
                      type="button"
                      className={`row order-finish__line order-finish__line--${status}${status === 'picked' ? ' row--success' : status === 'issue' ? ' row--danger' : ''}`}
                      onClick={() => onReturnToLine(line.id)}
                    >
                      <span className="order-finish__lineName">{line.productName}</span>
                      <span className="order-finish__lineMeta small">
                        {status === 'issue' && line.currentIssue
                          ? pickingIssueTypeLabel(line.currentIssue.issueType)
                          : `${line.collectorNumber ?? 'No number'}${line.variant ? ` · ${line.variant}` : ''}`}
                      </span>
                      {/* Quantity is where a mistake hides, so it is the loudest thing on the row. */}
                      {line.quantity > 1 ? (
                        <strong className="qty-pull order-finish__qty" data-emphasis="high">
                          {line.quantity}
                        </strong>
                      ) : (
                        <span className="order-finish__qty">{line.quantity}</span>
                      )}
                      <span className="order-finish__status small">
                        {status === 'picked'
                          ? 'Picked'
                          : status === 'issue'
                            ? 'Reported'
                            : 'Not looked at'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="dock">
        {/* "Finish picking", not "Complete": the picking is what ends here. The order still has
            to be packed and dispatched (PRD §36), so claiming it is complete overstates what
            just happened. */}
        <button
          type="button"
          className="btn btn--primary btn--large btn--block"
          onClick={onComplete}
        >
          {`Finish picking · ${cardsInHand} ${cardsInHand === 1 ? 'card' : 'cards'}`}
        </button>
        <button type="button" className="btn btn--quiet" onClick={onBackToCards}>
          Back to the cards
        </button>
      </div>
    </section>
  )
}
