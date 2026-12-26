import type { DeletionCheck } from '../../src/features/orders/deletionApi'

/** What the server says about orders nobody has touched. */
export function buildDeletionCheck(overrides: Partial<DeletionCheck> = {}): DeletionCheck {
  return {
    asOf: '2026-10-11T12:34:56.1234567+00:00',
    orderCounts: { inStorePickup: 0, shipping: 1 },
    isEveryOrder: false,
    claimedCount: 0,
    pickers: [],
    withUnresolvedIssueCount: 0,
    startedCount: 0,
    finishedCount: 0,
    ...overrides,
  }
}
