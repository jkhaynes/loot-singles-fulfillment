import type { NamedOrder } from '../orders/orderName'
import type { FulfillmentType, PickingIssueType } from '../orders/ordersApi'

export interface NextOrder extends NamedOrder {
  orderId: number
  fulfillmentType: FulfillmentType
  /** When the customer ordered; null when it isn't known. */
  orderedAt: string | null
  cardCount: number
  sets: string[]
}

export interface ReadyOrders {
  count: number
  next: NextOrder | null
}

export interface HeldOrder extends NamedOrder {
  orderId: number
  fulfillmentType: FulfillmentType
  cardCount: number
  pulledCount: number
}

export interface DashboardData {
  /** Whether the store has any order at all, whatever its status. */
  hasOrders: boolean
  readyToPick: Record<FulfillmentType, ReadyOrders>
  needsAttention: {
    count: number
    first:
      | (NamedOrder & {
          productName: string | null
          /** Null when nobody looked at the product. */
          issueType: PickingIssueType | null
        })
      | null
  }
  /** `count` is everyone; `first` names only the first few. */
  beingPicked: {
    count: number
    first: (NamedOrder & { employeeId: number; employeeName: string })[]
  }
  waitingToBePacked: number
  /**
   * The order the signed-in employee already holds, or null (016-mobile-picking FR-026). Never
   * another employee's order.
   */
  activeClaim: HeldOrder | null
  /** The types the store's import settings bring in. */
  importedTypes: FulfillmentType[]
}

export async function getDashboard(): Promise<DashboardData> {
  const response = await fetch('/api/dashboard', { credentials: 'include' })

  if (!response.ok) {
    throw new Error(`Failed to load dashboard (status ${response.status})`)
  }

  return (await response.json()) as DashboardData
}
