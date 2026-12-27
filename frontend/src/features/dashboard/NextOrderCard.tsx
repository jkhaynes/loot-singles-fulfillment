import type { ReactNode } from 'react'
import { countOf } from '../../components/countOf'
import { orderName } from '../orders/orderName'
import { OrderNumberLine } from '../orders/OrderNumberLine'
import { formatOrderTime } from '../orders/orderTime'
import { fulfillmentTypeNames } from '../orders/ordersApi'
import type { NextOrder } from './dashboardApi'
import { NextHead } from './NextHead'

interface NextOrderCardProps {
  order: NextOrder
  heading: string
  showSets?: boolean
  /** The button that starts it, when it belongs on the card. */
  children?: ReactNode
}

/** The next order of one type. */
export function NextOrderCard({ order, heading, showSets = false, children }: NextOrderCardProps) {
  return (
    <section className="next" aria-label={fulfillmentTypeNames[order.fulfillmentType]}>
      <NextHead heading={heading} type={order.fulfillmentType} />
      <div className="next__order">
        <div>
          <h2 className="next__id">{orderName(order)}</h2>
          <OrderNumberLine order={order} />
          {order.orderedAt && (
            <p className="small muted">Ordered {formatOrderTime(order.orderedAt)}</p>
          )}
        </div>
        <span className="next__cards">{countOf(order.cardCount, 'card')}</span>
      </div>
      {showSets && (
        <p className="secondary">
          From {countOf(order.sets.length, 'set')}: {order.sets.join(', ')}
        </p>
      )}
      {children}
    </section>
  )
}
