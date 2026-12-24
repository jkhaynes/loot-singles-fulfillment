import { FulfillmentTypeIcon } from './FulfillmentTypeIcon'
import { fulfillmentTypeColors, fulfillmentTypeNames } from './ordersApi'
import type { FulfillmentType } from './ordersApi'

/** Which kind of order this is, as a tag with square corners so it never reads as a status. */
export function FulfillmentTypeTag({ type }: { type: FulfillmentType }) {
  return (
    <span className="type" data-type={fulfillmentTypeColors[type]}>
      <FulfillmentTypeIcon type={type} />
      {fulfillmentTypeNames[type]}
    </span>
  )
}
