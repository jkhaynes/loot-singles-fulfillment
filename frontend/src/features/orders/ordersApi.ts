/** How an order reaches its customer. Every order is one or the other. */
export type FulfillmentType = 'inStorePickup' | 'shipping'

export const fulfillmentTypeNames: Record<FulfillmentType, string> = {
  inStorePickup: 'In-store pickup',
  shipping: 'Shipping',
}

export interface OrderListItem {
  orderId: number
  tcgplayerOrderId: string
  status: OrderStatus
  fulfillmentType: FulfillmentType
  /** Every copy of every card. */
  cardCount: number
  /** When the customer ordered; null when it isn't known. */
  orderedAt: string | null
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
  canDelete: boolean
  deleteBlockedReason: 'claimed_before' | null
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

export interface OrderDetail {
  orderId: number
  tcgplayerOrderId: string
  status: string
  fulfillmentType: FulfillmentType
  /** When the customer ordered; null when it isn't known. */
  orderedAt: string | null
  lines: OrderLineDetail[]
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
}

export interface OrderClaimUpdate {
  orderId: number
  tcgplayerOrderId: string
  status: string
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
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

export class OrderNotFoundError extends Error {
  constructor() {
    super('Order not found')
    this.name = 'OrderNotFoundError'
  }
}

export class OrderAlreadyDeletedError extends Error {
  constructor() {
    super('This order has already been deleted')
    this.name = 'OrderAlreadyDeletedError'
  }
}

export class OrderClaimedBeforeError extends Error {
  constructor() {
    super('This order has been claimed before and cannot be deleted')
    this.name = 'OrderClaimedBeforeError'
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

export async function recordPicked(orderId: number, lineId: number): Promise<OrderDetail> {
  const response = await fetch(`/api/orders/${orderId}/lines/${lineId}/pick`, {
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
    throw new Error(`Failed to record pick (status ${response.status})`)
  }

  return (await response.json()) as OrderDetail
}

export async function reportIssue(
  orderId: number,
  lineId: number,
  request: ReportIssueRequest,
): Promise<OrderDetail> {
  const response = await fetch(`/api/orders/${orderId}/lines/${lineId}/report-issue`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (response.status === 404) {
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw new NotYourClaimError()
  }

  if (!response.ok) {
    throw new Error(`Failed to report issue (status ${response.status})`)
  }

  return (await response.json()) as OrderDetail
}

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
    throw new OrderNotStartedError()
  }

  if (!response.ok) {
    throw new Error(`Failed to load the label (status ${response.status})`)
  }

  return (await response.json()) as LabelContent
}

export interface DeletionSummary {
  /** Opaque server timestamp; pass back unchanged to deleteAllOrders. */
  asOf: string
  deletableCount: number
  keptCount: number
  claimedCount: number
  withUnresolvedIssueCount: number
}

export interface DeleteAllResult {
  deletedCount: number
  keptCount: number
}

export async function getDeletionSummary(): Promise<DeletionSummary> {
  const response = await fetch('/api/orders/deletion-summary', { credentials: 'include' })

  if (!response.ok) {
    throw new Error(`Failed to load the deletion summary (status ${response.status})`)
  }

  return (await response.json()) as DeletionSummary
}

export async function deleteOrder(orderId: number): Promise<void> {
  const response = await fetch(`/api/orders/${orderId}`, {
    method: 'DELETE',
    credentials: 'include',
  })

  if (response.status === 404) {
    const body = (await response.json()) as { error?: string }
    if (body.error === 'order_already_deleted') {
      throw new OrderAlreadyDeletedError()
    }
    throw new OrderNotFoundError()
  }

  if (response.status === 409) {
    throw new OrderClaimedBeforeError()
  }

  if (!response.ok) {
    throw new Error(`Failed to delete order (status ${response.status})`)
  }
}

export async function deleteAllOrders(asOf: string): Promise<DeleteAllResult> {
  const response = await fetch('/api/orders/delete-all', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asOf }),
  })

  if (!response.ok) {
    throw new Error(`Failed to delete orders (status ${response.status})`)
  }

  return (await response.json()) as DeleteAllResult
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

export async function releaseOrder(orderId: number): Promise<OrderClaimUpdate> {
  const response = await fetch(`/api/orders/${orderId}/release`, {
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
    throw new Error(`Failed to release order (status ${response.status})`)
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
