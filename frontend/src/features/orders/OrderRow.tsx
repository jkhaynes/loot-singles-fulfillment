import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { OrderFacts, PhoneTypeIcon } from './OrderFacts'
import { orderName, orderNameAndNumber } from './orderName'
import { OrderNumberLine } from './OrderNumberLine'
import { orderStatusNames } from './ordersApi'
import type { OrderListItem } from './ordersApi'

interface OrderRowProps {
  order: OrderListItem
  isMine: boolean
  isClaiming: boolean
  /** One claim at a time: true while any order is being claimed. */
  isClaimDisabled: boolean
  onClaim: () => void
  /** Before the order: its tick box, when orders can be selected. */
  children?: ReactNode
}

/** One order in the list: plain words and one button. */
export function OrderRow({
  order,
  isMine,
  isClaiming,
  isClaimDisabled,
  onClaim,
  children,
}: OrderRowProps) {
  const isClaimed = order.claimedByEmployeeId !== null
  const holder =
    isClaimed && (isMine ? "You're picking" : `${order.claimedByEmployeeName} is picking`)
  // "Sam is picking" already says it's in progress. Any other status is still said: an issue
  // must not disappear because someone holds the order.
  const statusName = !(isClaimed && order.status === 'inProgress') && orderStatusNames[order.status]

  return (
    <article className="order" aria-label={`Order ${orderNameAndNumber(order)}`}>
      {children}
      <div className="order__main">
        <div>
          <p className="order__id">
            <Link className="link" to={`/orders/${order.orderId}`}>
              {orderName(order)}
            </Link>
            <PhoneTypeIcon type={order.fulfillmentType} />
          </p>
          <OrderNumberLine order={order} />
        </div>
        <div className="order__facts">
          <span className="order__status" data-status={order.status}>
            {[statusName, holder].filter(Boolean).join(' · ')}
          </span>
          <OrderFacts order={order} />
        </div>
      </div>
      <div className="order__actions">
        {isMine && (
          <Link className="btn" to={`/orders/${order.orderId}`}>
            Resume
          </Link>
        )}
        {!isClaimed && order.status !== 'packed' && (
          <button
            type="button"
            className="btn"
            aria-label={`Claim ${orderNameAndNumber(order)}`}
            disabled={isClaimDisabled}
            onClick={onClaim}
          >
            {isClaiming ? 'Claiming…' : 'Claim'}
          </button>
        )}
      </div>
    </article>
  )
}
