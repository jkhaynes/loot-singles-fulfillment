import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  claimOrder,
  EmployeeHasActiveClaimError,
  OrderAlreadyClaimedError,
  OrderAlreadyPackedError,
  OrderNotFoundError,
} from './ordersApi'
import type { NamedOrder } from './orderName'
import type { FulfillmentType } from './ordersApi'

export interface ClaimableOrder extends NamedOrder {
  orderId: number
  fulfillmentType: FulfillmentType
}

export interface ClaimProblem {
  order: ClaimableOrder
  error: unknown
}

/**
 * Claims an order from a list or card and opens it. `onOutdated` runs when the claim was refused
 * because what the page shows is no longer true. It should load the page again: the order can't be
 * pressed, and the refusal isn't explained, until that is done.
 */
export function useClaim(onOutdated: () => Promise<void>) {
  const navigate = useNavigate()
  const [claimingOrderId, setClaimingOrderId] = useState<number | null>(null)
  const [problem, setProblem] = useState<ClaimProblem | null>(null)

  async function claim(order: ClaimableOrder) {
    setClaimingOrderId(order.orderId)
    setProblem(null)
    try {
      await claimOrder(order.orderId)
      navigate(`/orders/${order.orderId}`)
    } catch (error) {
      if (
        error instanceof OrderAlreadyClaimedError ||
        error instanceof EmployeeHasActiveClaimError ||
        error instanceof OrderAlreadyPackedError ||
        error instanceof OrderNotFoundError
      ) {
        await onOutdated()
      }
      setProblem({ order, error })
      setClaimingOrderId(null)
    }
  }

  return { claim, claimingOrderId, problem, clearProblem: () => setProblem(null) }
}
