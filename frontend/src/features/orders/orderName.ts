export interface NamedOrder {
  tcgplayerOrderId: string
  /** Null when it isn't known, as for every order from a packing slip. */
  customerName: string | null
}

/** What an order is called: its customer, or its number when there is no name. */
export const orderName = (order: NamedOrder): string => order.customerName ?? order.tcgplayerOrderId

/** One order in a message, where the number has to be there too. */
export const orderNameAndNumber = (order: NamedOrder): string =>
  order.customerName ? `${order.customerName} (${order.tcgplayerOrderId})` : order.tcgplayerOrderId
