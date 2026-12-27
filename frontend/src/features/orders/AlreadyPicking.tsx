import { Link } from 'react-router-dom'
import { orderNameAndNumber } from './orderName'
import type { NamedOrder } from './orderName'

interface AlreadyPickingProps {
  /** Null when the server didn't say which order it is. */
  claimedOrderId: number | null
  /** The order this person already holds, when the page knows it. */
  heldOrder?: NamedOrder | null
}

/** A person picks one order at a time, so the way on is through the one they hold. */
export function AlreadyPicking({ claimedOrderId, heldOrder }: AlreadyPickingProps) {
  const held = heldOrder ? orderNameAndNumber(heldOrder) : 'another order'
  return (
    <>
      <p>
        You're already picking{' '}
        {claimedOrderId === null ? (
          held
        ) : (
          <Link className="link" to={`/orders/${claimedOrderId}`}>
            {held}
          </Link>
        )}
        .
      </p>
      <p>Finish or release it first.</p>
    </>
  )
}
