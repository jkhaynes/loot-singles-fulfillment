import type { NamedOrder } from './orderName'

/** The number under an order's name. Without a name the number is already in its place. */
export function OrderNumberLine({ order }: { order: NamedOrder }) {
  return order.customerName && <p className="small secondary">{order.tcgplayerOrderId}</p>
}
