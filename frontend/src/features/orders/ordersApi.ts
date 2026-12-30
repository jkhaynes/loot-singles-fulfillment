import type { NamedOrder } from './orderName'

/** How an order reaches its customer. Every order is one or the other. */
export type FulfillmentType = 'inStorePickup' | 'shipping'

export const fulfillmentTypeNames: Record<FulfillmentType, string> = {
  inStorePickup: 'In-store pickup',
  shipping: 'Shipping',
}

export interface OrderListItem extends NamedOrder {
  orderId: number
  status: OrderStatus
  fulfillmentType: FulfillmentType
  /** Every copy of every card. */
  cardCount: number
  /** When the customer ordered; null when it isn't known. */
  orderedAt: string | null
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
}

export type PickOutcome = 'picked' | 'hasIssue'

export const fulfillmentTypes: FulfillmentType[] = ['inStorePickup', 'shipping']

/** Each type as a noun: "1 pickup", "3 shipping orders". */
export const otherFulfillmentType = (type: FulfillmentType): FulfillmentType =>
  type === 'shipping' ? 'inStorePickup' : 'shipping'

export const fulfillmentTypeNouns: Record<FulfillmentType, { one: string; many: string }> = {
  inStorePickup: { one: 'pickup', many: 'pickups' },
  shipping: { one: 'shipping order', many: 'shipping orders' },
}

/** The design system's `data-type` value, which gives each type its color. */
export const fulfillmentTypeColors: Record<FulfillmentType, string> = {
  inStorePickup: 'pickup',
  shipping: 'shipping',
}

export type OrderStatus = 'ready' | 'inProgress' | 'needsAttention' | 'picked' | 'packed'

/** Every order status by name, in the order screens list them. */
export const orderStatusNames: Record<OrderStatus, string> = {
  ready: 'Ready',
  inProgress: 'In Progress',
  needsAttention: 'Needs Attention',
  picked: 'Picked',
  packed: 'Packed',
}

/** Human-readable label for an order status, so no screen renders the raw enum value. */
export function orderStatusLabel(status: string): string {
  return orderStatusNames[status as OrderStatus] ?? status
}

export type PickingIssueType =
  | 'cardNotFound'
  | 'insufficientQuantity'
  | 'wrongCardInLocation'
  | 'wrongVariant'
  | 'wrongCondition'
  | 'damaged'
  | 'inventoryDiscrepancy'
  | 'informationIncorrect'
  | 'other'

/** Issue types a picker can report, in the order they appear in the form (PRD §19.3). */
export const pickingIssueTypes: { value: PickingIssueType; label: string }[] = [
  { value: 'cardNotFound', label: 'Card Not Found' },
  { value: 'insufficientQuantity', label: 'Insufficient Quantity' },
  { value: 'wrongCardInLocation', label: 'Wrong Card In Location' },
  { value: 'wrongVariant', label: 'Wrong Variant' },
  { value: 'wrongCondition', label: 'Wrong Condition' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'inventoryDiscrepancy', label: 'Inventory Discrepancy' },
  { value: 'informationIncorrect', label: 'Information Incorrect' },
  { value: 'other', label: 'Other' },
]

/** The language worth showing beside the condition: anything but English. Null when nothing is. */
export function nonEnglishLanguage(language: string | null): string | null {
  return !language || language.trim().toLowerCase() === 'english' ? null : language
}

export function pickingIssueTypeLabel(issueType: string): string {
  return pickingIssueTypes.find((type) => type.value === issueType)?.label ?? issueType
}

export interface PickingIssueDetail {
  issueType: PickingIssueType
  requiredQuantity: number | null
  foundQuantity: number | null
  note: string | null
  reportedByEmployeeName: string | null
  reportedAt: string
}

export interface ReportIssueRequest {
  issueType: PickingIssueType
  requiredQuantity: number | null
  foundQuantity: number | null
  note: string | null
}

export interface OrderLineDetail {
  id: number
  pickOutcome: PickOutcome | null
  currentIssue: PickingIssueDetail | null
  productName: string
  productLine: string
  set: string
  /** Null for a line with no collector number, such as a sealed product. */
  collectorNumber: string | null
  rarity: string | null
  variant: string | null
  condition: string
  quantity: number
  imageUrl: string | null
  /** Null when not recorded; shown only when it is not English. */
  language: string | null
}

/** Why TCGplayer closed an order. */
export type CloseReason = 'finished' | 'cancelled'

export interface OrderDetail extends NamedOrder {
  orderId: number
  status: string
  fulfillmentType: FulfillmentType
  /** When the customer ordered; null when it isn't known. */
  orderedAt: string | null
  lines: OrderLineDetail[]
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
  /** Set when the order was closed on TCGplayer while someone still holds it. */
  closeReason: CloseReason | null
}

export interface OrderClaimUpdate {
  orderId: number
  tcgplayerOrderId: string
  status: string
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
  /** Set after releasing an order that was closed on TCGplayer: it has left the list. */
  closeReason: CloseReason | null
}

/** One employee who recorded a pick outcome on the order (FR-041). */
export interface LabelContributor {
  employeeId: number
  displayName: string
}

/** A product that keeps an order from being finished. */
export interface UnresolvedProduct {
  productName: string
  /** What was reported, or null when nobody looked at it. */
  issueType: PickingIssueType | null
}

/**
 * Everything printed on an order's label. Derived server-side from the order, so the label
 * cannot disagree with what it identifies and a reprint matches the original (FR-016, FR-017).
 */
export interface LabelContent {
  orderId: number
  tcgplayerOrderId: string
  /** Says where the sleeve goes. */
  fulfillmentType: FulfillmentType
  /** Physical cards pulled — the only count on the label (FR-004). */
  cardCount: number
  /** Every contributor, ordered by when they first contributed. */
  pickedBy: LabelContributor[]
  pickedAt: string | null
  isHeld: boolean
  unresolvedProducts: UnresolvedProduct[]
  /** Null until the issue-resolution feature records set-aside cards (FR-046). */
  setAsideCount: number | null
  /** Always false here; write-offs arrive with the issue-resolution feature (FR-014). */
  shipsShort: boolean
}

/** Nothing has been recorded on the order, so there is no label to print (FR-009). */
export class OrderNotStartedError extends Error {
  constructor() {
    super('Nothing has been picked on this order yet')
    this.name = 'OrderNotStartedError'
  }
}

/** TCGplayer finished or cancelled the order while it was being picked. It can only be released. */
export class OrderClosedError extends Error {
  constructor() {
    super('This order was closed on TCGplayer')
    this.name = 'OrderClosedError'
  }
}

export class OrderNotFoundError extends Error {
  constructor() {
    super('Order not found')
    this.name = 'OrderNotFoundError'
  }
}

export class NotYourClaimError extends Error {
  constructor() {
    super('This order is not claimed by you')
    this.name = 'NotYourClaimError'
  }
}

export class OrderNotClaimedError extends Error {
  constructor() {
    super('This order is no longer claimed by anyone')
    this.name = 'OrderNotClaimedError'
  }
}

export class NoOrdersAvailableError extends Error {
  constructor() {
    super('No orders are currently available')
    this.name = 'NoOrdersAvailableError'
  }
}

export class EmployeeHasActiveClaimError extends Error {
  claimedOrderId: number | null

  constructor(claimedOrderId: number | null) {
    super('You already have an order claimed')
    this.name = 'EmployeeHasActiveClaimError'
    this.claimedOrderId = claimedOrderId
  }
}

/**
 * The order has been packed, so it has left the picking workflow entirely (FR-045).
 * Separate from OrderAlreadyClaimedError because nobody is holding it — saying it is claimed
 * by someone would be false, and would send the picker looking for a person who does not exist.
 */
export class OrderAlreadyPackedError extends Error {
  constructor() {
    super('This order has already been packed')
    this.name = 'OrderAlreadyPackedError'
  }
}

export class OrderAlreadyClaimedError extends Error {
  claimedByEmployeeName: string | null

  constructor(claimedByEmployeeName: string | null) {
    super('This order is already claimed')
    this.name = 'OrderAlreadyClaimedError'
    this.claimedByEmployeeName = claimedByEmployeeName
  }
}

export async function getOrders(): Promise<OrderListItem[]> {
  const response = await fetch('/api/orders', { credentials: 'include' })

  if (!response.ok) {
    throw new Error(`Failed to load orders (status ${response.status})`)
  }

  return (await response.json()) as OrderListItem[]
}

export async function getOrderDetail(orderId: number): Promise<OrderDetail> {
  const response = await fetch(`/api/orders/${orderId}`, { credentials: 'include' })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (!response.ok) {
    throw new Error(`Failed to load order (status ${response.status})`)
  }

  return (await response.json()) as OrderDetail
}

async function conflictReason(conflict: Response): Promise<string> {
  return ((await conflict.json()) as { error: string }).error
}

/** Why a pick or a report was refused. */
async function outcomeRefusal(conflict: Response): Promise<Error> {
  switch (await conflictReason(conflict)) {
    case 'order_closed':
      return new OrderClosedError()
    case 'order_already_packed':
      return new OrderAlreadyPackedError()
    default:
      return new NotYourClaimError()
  }
}

/** Changes one line's outcome, and answers with the order as saved. */
async function postOutcome(
  orderId: number,
  lineId: number,
  action: 'pick' | 'undo-pick' | 'report-issue',
  request?: ReportIssueRequest,
): Promise<OrderDetail> {
  const response = await fetch(`/api/orders/${orderId}/lines/${lineId}/${action}`, {
    method: 'POST',
    credentials: 'include',
    ...(request && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    }),
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw await outcomeRefusal(response)
  }

  if (!response.ok) {
    throw new Error(`Failed to save ${action} (status ${response.status})`)
  }

  return (await response.json()) as OrderDetail
}

export const recordPicked = (orderId: number, lineId: number) =>
  postOutcome(orderId, lineId, 'pick')

/** Takes a pick back (027). The server decides what the line goes back to. */
export const undoPick = (orderId: number, lineId: number) =>
  postOutcome(orderId, lineId, 'undo-pick')

export const reportIssue = (orderId: number, lineId: number, request: ReportIssueRequest) =>
  postOutcome(orderId, lineId, 'report-issue', request)

interface ClaimConflictBody {
  error: string
  claimedOrderId?: number | null
  claimedByEmployeeName?: string | null
}

/** Claims the longest-waiting order of one type, never of the other. */
export async function pickNextOrder(fulfillmentType: FulfillmentType): Promise<OrderClaimUpdate> {
  const response = await fetch('/api/orders/pick-next', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fulfillmentType }),
  })

  if (response.status === 409) {
    const body = (await response.json()) as ClaimConflictBody
    if (body.error === 'no_orders_available') {
      throw new NoOrdersAvailableError()
    }
    throw new EmployeeHasActiveClaimError(body.claimedOrderId ?? null)
  }

  if (!response.ok) {
    throw new Error(`Failed to pick next order (status ${response.status})`)
  }

  return (await response.json()) as OrderClaimUpdate
}

export async function getOrderLabel(orderId: number): Promise<LabelContent> {
  const response = await fetch(`/api/orders/${orderId}/label`, {
    credentials: 'include',
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw (await conflictReason(response)) === 'order_closed'
      ? new OrderClosedError()
      : new OrderNotStartedError()
  }

  if (!response.ok) {
    throw new Error(`Failed to load the label (status ${response.status})`)
  }

  return (await response.json()) as LabelContent
}

export async function claimOrder(orderId: number): Promise<OrderClaimUpdate> {
  const response = await fetch(`/api/orders/${orderId}/claim`, {
    method: 'POST',
    credentials: 'include',
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    const body = (await response.json()) as ClaimConflictBody
    if (body.error === 'order_already_claimed') {
      throw new OrderAlreadyClaimedError(body.claimedByEmployeeName ?? null)
    }
    if (body.error === 'order_already_packed') {
      throw new OrderAlreadyPackedError()
    }
    throw new EmployeeHasActiveClaimError(body.claimedOrderId ?? null)
  }

  if (!response.ok) {
    throw new Error(`Failed to claim order (status ${response.status})`)
  }

  return (await response.json()) as OrderClaimUpdate
}

/** Gives the order up without finishing it: anyone can pick it again. */
export function releaseOrder(orderId: number): Promise<OrderClaimUpdate> {
  return endClaim(orderId, 'release')
}

/** Ends the picking and gives the order up. A product nobody looked at makes it need attention. */
export function finishOrder(orderId: number): Promise<OrderClaimUpdate> {
  return endClaim(orderId, 'finish')
}

async function endClaim(orderId: number, action: 'release' | 'finish'): Promise<OrderClaimUpdate> {
  const response = await fetch(`/api/orders/${orderId}/${action}`, {
    method: 'POST',
    credentials: 'include',
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw new NotYourClaimError()
  }

  if (!response.ok) {
    throw new Error(`Failed to ${action} order (status ${response.status})`)
  }

  return (await response.json()) as OrderClaimUpdate
}

export async function forceReleaseOrder(orderId: number): Promise<OrderClaimUpdate> {
  const response = await fetch(`/api/orders/${orderId}/force-release`, {
    method: 'POST',
    credentials: 'include',
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw new OrderNotClaimedError()
  }

  if (!response.ok) {
    throw new Error(`Failed to force-release order (status ${response.status})`)
  }

  return (await response.json()) as OrderClaimUpdate
}

/** The button that records a product as picked. More than one copy says so (PRD §15). */
export function pullLabel(quantity: number): string {
  return quantity > 1 ? `Pulled all ${quantity}` : 'Picked'
}
