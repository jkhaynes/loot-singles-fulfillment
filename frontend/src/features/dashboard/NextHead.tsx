import { FulfillmentTypeTag } from '../orders/FulfillmentTypeTag'
import type { FulfillmentType } from '../orders/ordersApi'

export function NextHead({ heading, type }: { heading: string; type: FulfillmentType }) {
  return (
    <div className="next__head">
      <span>{heading}</span>
      <FulfillmentTypeTag type={type} />
    </div>
  )
}
