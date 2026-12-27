import { Toast } from '../../components/Toast'
import { countOf } from '../../components/countOf'
import type { OrderDeletion } from './deletionApi'
import { orderNameAndNumber } from './orderName'

/** Orders that were kept stay named until something else happens on the page. */
export function KeptOrdersAlert({ kept }: { kept: OrderDeletion['kept'] }) {
  const isOne = kept.length === 1
  return (
    <div role="status" className="alert alert--warning">
      <p>
        {isOne ? `${orderNameAndNumber(kept[0])} was kept.` : `${kept.length} orders were kept.`}
      </p>
      {kept.map((order) => (
        <p key={order.orderId}>
          {order.claimedByEmployeeName ?? 'Someone'} started picking{' '}
          {isOne ? 'it' : orderNameAndNumber(order)} after you pressed Delete.
        </p>
      ))}
    </div>
  )
}

export function DeletedToast({ count, onDone }: { count: number; onDone: () => void }) {
  return <Toast onDone={onDone}>{countOf(count, 'order')} deleted</Toast>
}
