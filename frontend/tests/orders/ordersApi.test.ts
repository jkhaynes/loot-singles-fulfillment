import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getOrderLabel,
  NotYourClaimError,
  OrderAlreadyPackedError,
  OrderClosedError,
  OrderNotStartedError,
  recordPicked,
  reportIssue,
} from '../../src/features/orders/ordersApi'

const issue = {
  issueType: 'cardNotFound' as const,
  requiredQuantity: null,
  foundQuantity: null,
  note: null,
}

describe('ordersApi: why the server refused', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['a pick', () => recordPicked(1, 2), 'not_your_claim', NotYourClaimError],
    ['a report', () => reportIssue(1, 2, issue), 'not_your_claim', NotYourClaimError],
    ['a pick', () => recordPicked(1, 2), 'order_already_packed', OrderAlreadyPackedError],
    ['a report', () => reportIssue(1, 2, issue), 'order_already_packed', OrderAlreadyPackedError],
    ['a label', () => getOrderLabel(1), 'order_not_started', OrderNotStartedError],
  ])(
    'tells a closed order from any other reason for %s',
    async (_what, send, other, OtherError) => {
      const answer = (error: string) =>
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error }, { status: 409 })))

      answer('order_closed')
      await expect(send()).rejects.toBeInstanceOf(OrderClosedError)
      answer(other)
      await expect(send()).rejects.toBeInstanceOf(OtherError)
    },
  )
})
