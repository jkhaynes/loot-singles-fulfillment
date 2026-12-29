import type { ReactNode } from 'react'
import { countOf } from '../../components/countOf'
import { Sheet } from '../../components/Sheet'
import { fulfillmentTypeNames } from './ordersApi'
import type { OrderDetail } from './ordersApi'

interface OrderPanelProps {
  order: OrderDetail
  pulled: number
  total: number
  /** Prints the label, once there is one to print. */
  labelButton: ReactNode
  isReleasing: boolean
  isFinishing: boolean
  releaseError: string | null
  onSeeWholeOrder: () => void
  onRelease: () => void
  onClose: () => void
}

/** Everything about the order that isn't needed to pick the card on the screen (027). */
export function OrderPanel({
  order,
  pulled,
  total,
  labelButton,
  isReleasing,
  isFinishing,
  releaseError,
  onSeeWholeOrder,
  onRelease,
  onClose,
}: OrderPanelProps) {
  return (
    <Sheet
      title={order.customerName ?? 'Order details'}
      error={releaseError}
      onTapBeside={isReleasing ? undefined : onClose}
    >
      <dl className="order-facts-list">
        <div>
          <dt>Order</dt>
          <dd>{order.tcgplayerOrderId}</dd>
        </div>
        <div>
          <dt>Type</dt>
          <dd>{fulfillmentTypeNames[order.fulfillmentType]}</dd>
        </div>
        <div>
          <dt>Pulled</dt>
          <dd>{`${pulled} of ${countOf(total, 'card')}`}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="btn btn--large"
        disabled={isReleasing}
        onClick={onSeeWholeOrder}
      >
        See the whole order
      </button>
      {labelButton}
      <button
        type="button"
        className="btn btn--large"
        disabled={isReleasing || isFinishing}
        onClick={onRelease}
      >
        {isReleasing ? 'Releasing…' : 'Release order'}
      </button>
      <button type="button" className="btn btn--quiet" disabled={isReleasing} onClick={onClose}>
        Close
      </button>
    </Sheet>
  )
}
