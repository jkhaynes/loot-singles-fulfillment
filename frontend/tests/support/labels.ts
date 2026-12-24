import type { LabelContent } from '../../src/features/orders/ordersApi'

/** A finished shipping order's label, unless told otherwise. */
export function buildLabel(overrides: Partial<LabelContent> = {}): LabelContent {
  return {
    orderId: 42,
    tcgplayerOrderId: 'ORDER-DETAIL-42',
    fulfillmentType: 'shipping',
    cardCount: 1,
    pickedBy: [{ employeeId: 1, displayName: 'Test Picker' }],
    pickedAt: '2026-09-21T14:14:00Z',
    isHeld: false,
    unresolvedProducts: [],
    setAsideCount: null,
    shipsShort: false,
    ...overrides,
  }
}
