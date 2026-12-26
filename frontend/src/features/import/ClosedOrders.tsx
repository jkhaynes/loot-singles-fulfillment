import { countOf } from '../../components/countOf'
import { useAuth } from '../auth/AuthContext'
import type { FulfillmentType } from '../orders/ordersApi'
import type { ClosedOrder } from './importApi'

// Where a finished order waits, which is where a cancelled one has to be taken from.
const finishedPlaces: Record<FulfillmentType, string> = {
  inStorePickup: 'the pickup bin',
  shipping: 'the back',
}

/** The orders an update took off the lists, and what somebody still has to do about them. */
export function ClosedOrders({ orders }: { orders: ClosedOrder[] }) {
  const { employee } = useAuth()
  const held = orders.filter((order) => order.claimedByEmployeeId !== null)
  const gone = orders.filter((order) => order.claimedByEmployeeId === null)
  const finished = gone.filter((order) => order.reason === 'finished')
  const cancelled = gone.filter((order) => order.reason === 'cancelled')
  const toPutAway = cancelled.filter((order) => order.wasPicked || order.needsAttention)

  return (
    <>
      {finished.length > 0 && (
        <div className="alert">
          <p>{countOf(finished.length, 'order')} finished on TCGplayer</p>
          <p>Taken off the list.</p>
        </div>
      )}
      {cancelled.length > 0 && (
        <div
          role={toPutAway.length > 0 ? 'alert' : undefined}
          className={toPutAway.length > 0 ? 'alert alert--warning' : 'alert'}
        >
          <p>{countOf(cancelled.length, 'order')} cancelled on TCGplayer</p>
          <p>Taken off the list.</p>
          {toPutAway.map((order) => (
            <p key={order.orderId}>
              <strong>{order.tcgplayerOrderId}</strong>{' '}
              {order.needsAttention
                ? 'is in the Review area. Take it out'
                : `was already picked. Take it out of ${finishedPlaces[order.fulfillmentType]}`}{' '}
              and put the cards away.
            </p>
          ))}
        </div>
      )}
      {held.map((order) => (
        <div key={order.orderId} role="alert" className="alert alert--warning">
          <p>
            {order.tcgplayerOrderId}{' '}
            {order.reason === 'cancelled' ? 'was cancelled' : 'is finished on TCGplayer'}, but{' '}
            {order.claimedByEmployeeId === employee?.employeeId
              ? 'you are'
              : `${order.claimedByEmployeeName} is`}{' '}
            picking it
          </p>
          <p>It stays on the list until it is released.</p>
        </div>
      ))}
    </>
  )
}
