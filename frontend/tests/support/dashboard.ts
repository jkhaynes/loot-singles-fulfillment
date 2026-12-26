import type { DashboardData, NextOrder } from '../../src/features/dashboard/dashboardApi'

const nothing = { count: 0, next: null }

/** A store with orders, but nothing to do, unless told otherwise. */
export function buildDashboard(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    hasOrders: true,
    readyToPick: { inStorePickup: nothing, shipping: nothing },
    needsAttention: { count: 0, first: null },
    beingPicked: { count: 0, first: [] },
    waitingToBePacked: 0,
    activeClaim: null,
    importedTypes: ['inStorePickup', 'shipping'],
    ...overrides,
  }
}

/** How many orders of each type are ready. Which one is next is left out. */
export function readyCounts(inStorePickup: number, shipping: number): DashboardData {
  const next: NextOrder | null = null
  return buildDashboard({
    readyToPick: {
      inStorePickup: { count: inStorePickup, next },
      shipping: { count: shipping, next },
    },
  })
}
