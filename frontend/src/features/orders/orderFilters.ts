import { fulfillmentTypes } from './ordersApi'
import type { FulfillmentType, OrderStatus } from './ordersApi'

export type OrderTypeTab = 'all' | FulfillmentType
export const orderTypeTabs: OrderTypeTab[] = ['all', ...fulfillmentTypes]
export type StatusChoice = 'any' | OrderStatus

export function ordersOfType<T extends { fulfillmentType: FulfillmentType }>(
  orders: T[],
  tab: OrderTypeTab,
): T[] {
  return tab === 'all' ? orders : orders.filter((order) => order.fulfillmentType === tab)
}

export function ordersWithStatus<T extends { status: OrderStatus }>(
  orders: T[],
  status: StatusChoice,
): T[] {
  return status === 'any' ? orders : orders.filter((order) => order.status === status)
}
