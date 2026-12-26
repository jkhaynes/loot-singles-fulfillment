import { AlreadyPicking } from './AlreadyPicking'
import {
  EmployeeHasActiveClaimError,
  OrderAlreadyClaimedError,
  OrderAlreadyPackedError,
  OrderNotFoundError,
} from './ordersApi'
import type { ClaimProblem } from './useClaim'

interface ClaimProblemAlertProps {
  problem: ClaimProblem
  /** The number of the order this person already holds, when the page knows it. */
  heldOrderNumber?: string
  /** What to do when the order can't be had. */
  advice?: string
}

/** Why an order couldn't be claimed, and what to do instead. */
export function ClaimProblemAlert({
  problem: { order, error },
  heldOrderNumber,
  advice = 'Choose another order.',
}: ClaimProblemAlertProps) {
  return (
    <div role="alert" className="alert alert--warning">
      {error instanceof OrderAlreadyClaimedError ? (
        <>
          <p>
            {error.claimedByEmployeeName ?? 'Someone else'} just started {order.tcgplayerOrderId}.
          </p>
          <p>{advice}</p>
        </>
      ) : error instanceof OrderAlreadyPackedError || error instanceof OrderNotFoundError ? (
        <>
          <p>{order.tcgplayerOrderId} can no longer be picked.</p>
          <p>{advice}</p>
        </>
      ) : error instanceof EmployeeHasActiveClaimError ? (
        <AlreadyPicking claimedOrderId={error.claimedOrderId} heldOrderNumber={heldOrderNumber} />
      ) : (
        <p>Couldn't claim {order.tcgplayerOrderId}. Try again.</p>
      )}
    </div>
  )
}
