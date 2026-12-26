import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  markPacked,
  OrderAlreadyPackedError,
  OrderIsPickupError,
  OrderNotPickedError,
} from '../../src/features/packing/packingApi'

afterEach(() => vi.unstubAllGlobals())

describe('markPacked', () => {
  it.each([
    ['order_already_packed', OrderAlreadyPackedError],
    ['order_is_pickup', OrderIsPickupError],
    ['order_not_awaiting_packing', OrderNotPickedError],
  ])('tells %s apart from the other refusals', async (error, expected) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error }), { status: 409 })),
    )
    await expect(markPacked(1)).rejects.toBeInstanceOf(expected)
  })
})
