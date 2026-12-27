import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import { useIsPhone } from '../../components/useIsPhone'
import { BottomAction } from '../navigation/BottomAction'
import { orderName } from '../orders/orderName'
import { OrderNumberLine } from '../orders/OrderNumberLine'
import type { HeldOrder } from './dashboardApi'
import { NextHead } from './NextHead'

/** The order this person already holds, to go on with. */
export function HeldOrderCard({ order }: { order: HeldOrder }) {
  const isPhone = useIsPhone()
  const resume = (
    <Link className="btn btn--primary btn--large btn--block" to={`/orders/${order.orderId}`}>
      Resume picking
    </Link>
  )
  return (
    <section className="next">
      <NextHead heading="You're picking this order" type={order.fulfillmentType} />
      <div className="next__order">
        <div>
          <h2 className="next__id">{orderName(order)}</h2>
          <OrderNumberLine order={order} />
        </div>
        <span className="next__cards">
          {order.pulledCount} of {countOf(order.cardCount, 'card')} pulled
        </span>
      </div>
      {isPhone ? <BottomAction>{resume}</BottomAction> : resume}
    </section>
  )
}
