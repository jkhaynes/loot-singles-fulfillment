import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkDeletion, deleteOrders } from '../../src/features/orders/deletionApi'

function mockFetch(status: number, body?: unknown) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sent(fetchMock: ReturnType<typeof mockFetch>) {
  const [url, init] = fetchMock.mock.calls[0]
  return { url, method: init.method, body: JSON.parse(init.body) }
}

afterEach(() => vi.unstubAllGlobals())

describe('deletionApi', () => {
  it('asks the server about the selected orders', async () => {
    const fetchMock = mockFetch(200, { claimedCount: 1 })
    expect(await checkDeletion([3, 4])).toEqual({ claimedCount: 1 })
    expect(sent(fetchMock)).toEqual({
      url: '/api/orders/deletion-check',
      method: 'POST',
      body: { orderIds: [3, 4] },
    })
  })

  it("sends the server's own time back unchanged", async () => {
    const fetchMock = mockFetch(200, { deletedCount: 2, kept: [] })
    const asOf = '2026-10-11T12:34:56.1234567+00:00'
    expect(await deleteOrders([3, 4], asOf)).toEqual({ deletedCount: 2, kept: [] })
    expect(sent(fetchMock)).toEqual({
      url: '/api/orders/delete',
      method: 'POST',
      body: { orderIds: [3, 4], asOf },
    })
  })

  it('throws when either is refused', async () => {
    mockFetch(500)
    await expect(checkDeletion([3])).rejects.toThrow('status 500')
    mockFetch(400)
    await expect(deleteOrders([3], 'x')).rejects.toThrow('status 400')
  })
})
