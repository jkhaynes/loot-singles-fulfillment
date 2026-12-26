import { useIsPhone } from '../../components/useIsPhone'
import { FulfillmentTypeIcon } from './FulfillmentTypeIcon'
import { formatOrderTime } from './orderTime'
import { fulfillmentTypeColors, fulfillmentTypeNames } from './ordersApi'
import type { FulfillmentType } from './ordersApi'

/** The type beside the order number on a phone, where there is no column for it. */
export function PhoneTypeIcon({ type }: { type: FulfillmentType }) {
  if (!useIsPhone()) return null
  return (
    <span
      className="type-icon"
      data-type={fulfillmentTypeColors[type]}
      title={fulfillmentTypeNames[type]}
    >
      <FulfillmentTypeIcon type={type} />
    </span>
  )
}

interface OrderFactsProps {
  order: { fulfillmentType: FulfillmentType; cardCount: number; orderedAt: string | null }
}

/** What every order row says, on the Orders list and at the packing desk: type, cards and time. */
export function OrderFacts({ order }: OrderFactsProps) {
  const isPhone = useIsPhone()
  return (
    <>
      {!isPhone && (
        <span className="order__type" data-type={fulfillmentTypeColors[order.fulfillmentType]}>
          <FulfillmentTypeIcon type={order.fulfillmentType} />
          {fulfillmentTypeNames[order.fulfillmentType]}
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
    </>
  )
}
