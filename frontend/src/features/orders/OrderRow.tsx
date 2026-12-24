import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useIsPhone } from '../../components/useIsPhone'
import { FulfillmentTypeIcon } from './FulfillmentTypeIcon'
import { formatOrderTime } from './orderTime'
import { fulfillmentTypeColors, fulfillmentTypeNames, orderStatusNames } from './ordersApi'
import type { OrderListItem } from './ordersApi'

interface OrderRowProps {
  order: OrderListItem
  isMine: boolean
  isClaiming: boolean
  /** One claim at a time: true while any order is being claimed. */
  isClaimDisabled: boolean
  onClaim: () => void
  /** Further actions, after Claim or Resume. */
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
  const isPhone = useIsPhone()
  const typeName = fulfillmentTypeNames[order.fulfillmentType]
  const typeColor = fulfillmentTypeColors[order.fulfillmentType]
  const typeIcon = <FulfillmentTypeIcon type={order.fulfillmentType} />
  const isClaimed = order.claimedByEmployeeId !== null
  const holder =
    isClaimed && (isMine ? "You're picking" : `${order.claimedByEmployeeName} is picking`)
  // "Sam is picking" already says it's in progress. Any other status is still said: an issue
  // must not disappear because someone holds the order.
  const statusName = !(isClaimed && order.status === 'inProgress') && orderStatusNames[order.status]

  return (
    <article className="order" aria-label={`Order ${order.tcgplayerOrderId}`}>
      <div className="order__main">
        <p className="order__id">
          <Link className="link" to={`/orders/${order.orderId}`}>
            {order.tcgplayerOrderId}
          </Link>
          {isPhone && (
            <span className="type-icon" data-type={typeColor} title={typeName}>
              {typeIcon}
            </span>
          )}
        </p>
        <div className="order__facts">
          <span className="order__status" data-status={order.status}>
            {[statusName, holder].filter(Boolean).join(' · ')}
          </span>
          {!isPhone && (
            <span className="order__type" data-type={typeColor}>
              {typeIcon}
              {typeName}
            </span>
          )}
          {/* A plain number: how big an order is, is not a warning. */}
          <span className="order__cards">
            {order.cardCount}
            {isPhone && (order.cardCount === 1 ? ' card' : ' cards')}
          </span>
          {order.orderedAt && (
            <time className="order__time" dateTime={order.orderedAt}>
              {formatOrderTime(order.orderedAt)}
            </time>
          )}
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
            aria-label={`Claim ${order.tcgplayerOrderId}`}
            disabled={isClaimDisabled}
            onClick={onClaim}
          >
            {isClaiming ? 'Claiming…' : 'Claim'}
          </button>
        )}
        {children}
      </div>
    </article>
  )
}
