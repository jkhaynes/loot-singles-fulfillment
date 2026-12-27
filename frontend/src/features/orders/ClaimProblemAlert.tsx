import { AlreadyPicking } from './AlreadyPicking'
import { orderNameAndNumber } from './orderName'
import type { NamedOrder } from './orderName'
import {
  EmployeeHasActiveClaimError,
  OrderAlreadyClaimedError,
  OrderAlreadyPackedError,
  OrderNotFoundError,
} from './ordersApi'
import type { ClaimProblem } from './useClaim'

interface ClaimProblemAlertProps {
  problem: ClaimProblem
  /** The order this person already holds, when the page knows it. */
  heldOrder?: NamedOrder | null
  /** What to do when the order can't be had. */
  advice?: string
}

/** Why an order couldn't be claimed, and what to do instead. */
export function ClaimProblemAlert({
  problem: { order, error },
  heldOrder,
  advice = 'Choose another order.',
}: ClaimProblemAlertProps) {
  return (
    <div role="alert" className="alert alert--warning">
      {error instanceof OrderAlreadyClaimedError ? (
        <>
          <p>
            {error.claimedByEmployeeName ?? 'Someone else'} just started {orderNameAndNumber(order)}
            .
          </p>
          <p>{advice}</p>
        </>
      ) : error instanceof OrderAlreadyPackedError || error instanceof OrderNotFoundError ? (
        <>
          <p>{orderNameAndNumber(order)} can no longer be picked.</p>
          <p>{advice}</p>
        </>
      ) : error instanceof EmployeeHasActiveClaimError ? (
        <AlreadyPicking claimedOrderId={error.claimedOrderId} heldOrder={heldOrder} />
      ) : (
        <p>Couldn't claim {orderNameAndNumber(order)}. Try again.</p>
      )}
    </div>
  )
}
