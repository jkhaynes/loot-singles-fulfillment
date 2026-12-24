import { Link } from 'react-router-dom'

interface AlreadyPickingProps {
  /** Null when the server didn't say which order it is. */
  claimedOrderId: number | null
  /** The number of the order this person already holds, when the page knows it. */
  heldOrderNumber?: string
}

/** A person picks one order at a time, so the way on is through the one they hold. */
export function AlreadyPicking({
  claimedOrderId,
  heldOrderNumber = 'another order',
}: AlreadyPickingProps) {
  return (
    <>
      <p>
        You're already picking{' '}
        {claimedOrderId === null ? (
          heldOrderNumber
        ) : (
          <Link className="link" to={`/orders/${claimedOrderId}`}>
            {heldOrderNumber}
          </Link>
        )}
        .
      </p>
      <p>Finish or release it first.</p>
    </>
  )
}
