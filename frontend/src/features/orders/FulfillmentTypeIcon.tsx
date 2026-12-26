import { StoreIcon, TruckIcon } from '../../components/icons'
import type { FulfillmentType } from './ordersApi'

/** The storefront for pickups, the truck for shipping. */
export function FulfillmentTypeIcon({ type }: { type: FulfillmentType }) {
  return type === 'inStorePickup' ? <StoreIcon /> : <TruckIcon />
}
