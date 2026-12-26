import { OrderFacts, PhoneTypeIcon } from '../orders/OrderFacts'
import type { PackingView } from './packingApi'

/** One order waiting to be packed. Nothing to press: packing starts with a scan. */
export function WaitingRow({ order }: { order: PackingView }) {
  return (
    <li className="order">
      <div className="order__main">
        <p className="order__id">
          <strong>Order {order.orderId}</strong>
          <PhoneTypeIcon type={order.fulfillmentType} />
        </p>
        <div className="order__facts">
          <span className="packing-desk__waitingNumber">{order.tcgplayerOrderId}</span>
          <OrderFacts order={order} />
        </div>
      </div>
    </li>
  )
}
