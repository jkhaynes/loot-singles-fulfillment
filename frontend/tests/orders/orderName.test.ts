import { describe, expect, it } from 'vitest'
import { orderName, orderNameAndNumber } from '../../src/features/orders/orderName'

const named = { tcgplayerOrderId: 'F8433182-7B9B3B-BC75E', customerName: 'Priya Ramanathan' }
const unnamed = { tcgplayerOrderId: 'F8433182-7B9B3B-BC75E', customerName: null }

describe('what an order is called', () => {
  it('is the customer, or the number of an order without a name', () => {
    expect(orderName(named)).toBe('Priya Ramanathan')
    expect(orderName(unnamed)).toBe('F8433182-7B9B3B-BC75E')
  })

  it('has the number too in a message, once', () => {
    expect(orderNameAndNumber(named)).toBe('Priya Ramanathan (F8433182-7B9B3B-BC75E)')
    expect(orderNameAndNumber(unnamed)).toBe('F8433182-7B9B3B-BC75E')
  })
})
