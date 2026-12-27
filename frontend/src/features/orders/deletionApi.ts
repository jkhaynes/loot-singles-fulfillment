import type { NamedOrder } from './orderName'
import type { FulfillmentType } from './ordersApi'

/** What deleting some orders would interrupt, as the server sees it now. */
export interface DeletionCheck {
  /** The server's own time. It goes back unchanged: an order claimed after it is kept. */
  asOf: string
  /** Only orders that still exist: someone may have deleted one already. */
  orderCounts: Record<FulfillmentType, number>
  isEveryOrder: boolean
  claimedCount: number
  pickers: { employeeId: number; displayName: string }[]
  withUnresolvedIssueCount: number
  /** Partly picked, with nobody picking now. */
  startedCount: number
  /** Picked or packed. */
  finishedCount: number
}

export interface KeptOrder extends NamedOrder {
  orderId: number
  /** Null when they gave the order up again meanwhile. */
  claimedByEmployeeName: string | null
}

export interface OrderDeletion {
  deletedCount: number
  /** Orders someone started picking after the check. */
  kept: KeptOrder[]
}

async function post<T>(url: string, body: object): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(`Failed to delete orders (status ${response.status})`)
  }

  return (await response.json()) as T
}

export const checkDeletion = (orderIds: number[]) =>
  post<DeletionCheck>('/api/orders/deletion-check', { orderIds })

export const deleteOrders = (orderIds: number[], asOf: string) =>
  post<OrderDeletion>('/api/orders/delete', { orderIds, asOf })
