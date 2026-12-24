import { StoreIcon, TruckIcon } from '../../components/icons'
import { fulfillmentTypeNames } from './ordersApi'
import type { FulfillmentType } from './ordersApi'

/** Which kind of order this is, as a tag with square corners so it never reads as a status. */
export function FulfillmentTypeTag({ type }: { type: FulfillmentType }) {
  const isPickup = type === 'inStorePickup'
  return (
    <span className="type" data-type={isPickup ? 'pickup' : 'shipping'}>
      {isPickup ? <StoreIcon /> : <TruckIcon />}
      {fulfillmentTypeNames[type]}
    </span>
  )
}
