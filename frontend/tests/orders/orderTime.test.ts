import { describe, expect, it } from 'vitest'
import { formatOrderTime } from '../../src/features/orders/orderTime'

const now = new Date(2026, 11, 23, 12, 0)

describe('formatOrderTime', () => {
  it('says Today for an order placed today', () => {
    expect(formatOrderTime(new Date(2026, 11, 23, 8, 10).toISOString(), now)).toBe('Today, 8:10 AM')
  })

  it('gives the date for an older order', () => {
    expect(formatOrderTime(new Date(2026, 11, 20, 16, 12).toISOString(), now)).toBe(
      'Dec 20, 4:12 PM',
    )
  })

  it('adds the year when it is not this one', () => {
    expect(formatOrderTime(new Date(2025, 11, 20, 16, 12).toISOString(), now)).toBe(
      'Dec 20, 2025, 4:12 PM',
    )
  })
})
