import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import type { OrderDetail, OrderLineDetail } from '../../src/features/orders/ordersApi'
import { buildLabel } from '../support/labels'
import { buildIssueLine, buildLine, buildOrder } from '../support/orderBuilders'
import { installMatchMedia } from '../support/matchMedia'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  undoPick: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const lines = () => [
  buildLine({ id: 1, set: 'Alpha', productName: 'First Card' }),
  buildLine({ id: 2, set: 'Beta', productName: 'Second Card', quantity: 4 }),
  buildLine({ id: 3, set: 'Beta', productName: 'Third Card' }),
]

let media: ReturnType<typeof installMatchMedia>

beforeEach(() => {
  vi.resetAllMocks()
  // Time is the test's own: the offer lasts 5 seconds, and a double tap half of one.
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'performance'],
    shouldAdvanceTime: true,
    advanceTimeDelta: 1,
  })
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
  media = installMatchMedia(390)
})
afterEach(() => {
  media.restore()
  vi.useRealTimers()
})

const passes = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tap = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)))
/** Taps the main button once it listens again after the last move. */
const pick = async (name: string | RegExp = 'Picked') => {
  await passes(600)
  await tap(name)
}
const next = () => tap(/^(Skip|Next|Review)$/)
const expectCard = (name: string) =>
  expect(screen.getByRole('heading', { name, level: 2 })).toBeInTheDocument()
const expectReview = () =>
  expect(screen.getByRole('region', { name: 'Final review' })).toBeInTheDocument()
const offer = () => screen.getByRole('status')
const expectNoOffer = () =>
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()

/** Opens the order, with a server that keeps what it is told. */
async function openOrder(all: OrderLineDetail[] = lines()) {
  let order: OrderDetail = buildOrder({ lines: all })
  const record = (lineId: number, change: (line: OrderLineDetail) => OrderLineDetail) => {
    order = {
      ...order,
      lines: order.lines.map((line) => (line.id === lineId ? change(line) : line)),
    }
    return order
  }
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
  vi.mocked(ordersApi.recordPicked).mockImplementation(async (_, lineId) =>
    record(lineId, (line) => ({ ...line, pickOutcome: 'picked', currentIssue: null })),
  )
  vi.mocked(ordersApi.undoPick).mockImplementation(async (_, lineId) =>
    record(lineId, () => all.find((line) => line.id === lineId)!),
  )
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await waitFor(() => expect(screen.getAllByRole('article')[0]).toBeInTheDocument())
}

function holdUndo() {
  const save = vi.mocked(ordersApi.undoPick).getMockImplementation()!
  let settle: (fails: boolean) => void = () => {}
  vi.mocked(ordersApi.undoPick).mockImplementationOnce(async (...args) => {
    const fails = await new Promise<boolean>((resolve) => (settle = resolve))
    if (fails) throw new Error('offline')
    return save(...args)
  })
  return { saves: () => act(async () => settle(false)), fails: () => act(async () => settle(true)) }
}

describe('OrderDetailPage on a phone: undoing a pick', () => {
  it('offers it on the next card, and takes the picker back to the card as it was', async () => {
    await openOrder()
    await pick()
    expectCard('Second Card')
    expect(offer()).toHaveTextContent('Picked First Card')
    expect(screen.getByText('1 of 6')).toBeInTheDocument()

    await tap('Undo')
    expect(ordersApi.undoPick).toHaveBeenCalledExactlyOnceWith(1, 1)
    expectCard('First Card')
    expect(button('Picked')).toBeEnabled()
    expect(screen.getByText('0 of 6')).toBeInTheDocument()
    expectNoOffer()
    expect(screen.queryByText(/^New set ·/)).not.toBeInTheDocument()
  })

  it('says how many copies, and brings back the new-set highlight', async () => {
    await openOrder()
    await pick()
    expect(screen.getByText('New set · 5 cards')).toBeInTheDocument()
    await pick('Pulled all 4')
    expectCard('Third Card')
    expect(offer()).toHaveTextContent('Picked all 4 · Second Card')

    await tap('Undo')
    expectCard('Second Card')
    expect(screen.getByText('New set · 5 cards')).toBeInTheDocument()
  })

  it('offers it on the final review', async () => {
    await openOrder([lines()[0]])
    await pick()
    expectReview()
    expect(offer()).toHaveTextContent('Picked First Card')
    await tap('Undo')
    expectCard('First Card')
  })

  it('brings back the report when the pick was a "Resolved"', async () => {
    await openOrder([buildIssueLine({ id: 1, productName: 'First Card' }), lines()[2]])
    await tap('Card Not Found')
    await tap(/^Resolved/)
    expectCard('Third Card')
    await tap('Undo')
    expectCard('First Card')
    expect(button('Card Not Found')).toBeInTheDocument()
  })

  it('ends after 5 seconds, wherever the picker has moved', async () => {
    await openOrder()
    await pick()
    await next()
    await passes(4500)
    expectCard('Third Card')
    expect(button('Undo')).toBeInTheDocument()
    await passes(600)
    expectNoOffer()
    expect(screen.getByText('Review the order')).toBeInTheDocument()
  })

  it('ends when another pick starts', async () => {
    await openOrder()
    await pick()
    vi.mocked(ordersApi.recordPicked).mockReturnValueOnce(new Promise(() => {}))
    await pick('Pulled all 4')
    expectNoOffer()
  })

  it('never hides for good that this card was not saved', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    vi.mocked(ordersApi.recordPicked).mockRejectedValueOnce(new Error('offline'))
    await pick('Pulled all 4')
    expect(button('Undoing…')).toBeInTheDocument()

    await undo.saves()
    expectCard('First Card')
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save Second Card.")
  })

  it('does not take a report away that is being written', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    expect(button('Report issue')).toBeDisabled()
    await undo.saves()
    expect(button('Report issue')).toBeEnabled()
  })

  it('ignores the second tap of a double tap on Undo', async () => {
    await openOrder()
    await pick()
    await tap('Undo')
    await tap('Picked')
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(1)
    await pick()
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(2)
  })

  it('says it is undoing, and does not finish the order meanwhile', async () => {
    await openOrder([lines()[0]])
    await pick()
    await passes(600)
    const undo = holdUndo()
    await tap('Undo')
    expect(button('Undoing…')).toBeDisabled()
    await tap(/^Finish picking/)
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()
    // However long it takes.
    await passes(6000)
    expect(button('Undoing…')).toBeInTheDocument()

    await undo.saves()
    expectCard('First Card')
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()
  })

  it('is gone once finishing begins', async () => {
    await openOrder([lines()[0]])
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    vi.mocked(ordersApi.finishOrder).mockRejectedValue(new Error('offline'))
    await pick()
    await passes(600)
    await tap(/^Finish picking/)
    expectNoOffer()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't finish this order. Try again.")
  })

  it('is not offered for a pick that is saved once finishing has begun', async () => {
    await openOrder([lines()[0]])
    vi.mocked(ordersApi.getOrderLabel).mockReturnValue(new Promise(() => {}))
    const save = vi.mocked(ordersApi.recordPicked).getMockImplementation()!
    let release: () => void = () => {}
    vi.mocked(ordersApi.recordPicked).mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => (release = resolve))
      return save(...args)
    })
    await pick()
    await next()
    await tap(/^Finish picking/)
    await act(async () => release())
    expect(ordersApi.getOrderLabel).toHaveBeenCalled()
    expectNoOffer()
  })

  it('stops saying an undo failed once finishing begins', async () => {
    await openOrder([lines()[0]])
    vi.mocked(ordersApi.getOrderLabel).mockReturnValue(new Promise(() => {}))
    await pick()
    await passes(600)
    const undo = holdUndo()
    await tap('Undo')
    await undo.fails()
    await tap(/^Finish picking/)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not finish the order while undoing, when the phone is turned either', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    act(() => media.setWidth(844))
    await tap(/^Finish picking/)
    await undo.saves()
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()
  })

  it('says when it could not be saved, and can be tried again', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    await undo.fails()
    expectCard('Second Card')
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't undo. First Card is still picked.",
    )
    expect(screen.getByText('1 of 6')).toBeInTheDocument()

    await tap('Try again')
    expectCard('First Card')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('stops saying it failed once the picker moves', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    await undo.fails()
    await next()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a failed undo when the phone is turned', async () => {
    await openOrder()
    await pick()
    const undo = holdUndo()
    await tap('Undo')
    act(() => media.setWidth(844))
    await undo.fails()
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't undo that pick. Try refreshing the page.",
    )
    act(() => media.setWidth(390))
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't undo. First Card is still picked.",
    )
  })

  it('says a saved pick before another card that was not saved', async () => {
    await openOrder()
    let fail: () => void = () => {}
    vi.mocked(ordersApi.recordPicked).mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new Error('offline')))),
    )
    await pick()
    await next()
    await act(async () => fail())
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save First Card.")

    await pick('Pulled all 4')
    expect(offer()).toHaveTextContent('Picked all 4 · Second Card')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await passes(5100)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save First Card.")
  })

  it('offers nothing for a card that was already picked', async () => {
    const [first, ...rest] = lines()
    await openOrder([{ ...first, pickOutcome: 'picked' }, ...rest])
    await pick('Picked ✓')
    expectCard('Second Card')
    expectNoOffer()
  })

  it('offers nothing on a computer', async () => {
    media.setWidth(1280)
    await openOrder()
    const first = screen.getAllByRole('article')[0]
    await act(
      async () => void fireEvent.click(within(first).getByRole('button', { name: /pick/i })),
    )
    expect(ordersApi.recordPicked).toHaveBeenCalled()
    expectNoOffer()
  })
})
