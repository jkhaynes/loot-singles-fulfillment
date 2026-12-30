import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { installMatchMedia } from '../support/matchMedia'
import { buildLabel } from '../support/labels'
import { buildLine, buildOrder } from '../support/orderBuilders'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const THIS_CARD = "Couldn't save this pick. Try again."

const lines = [
  buildLine({ id: 1, productName: 'First Card (0714)', collectorNumber: '#714' }),
  buildLine({ id: 2, productName: 'Second Card' }),
  buildLine({ id: 3, productName: 'Third Card' }),
]
const orderWithPicked = (...ids: number[]) =>
  buildOrder({
    lines: lines.map((line) => (ids.includes(line.id) ? { ...line, pickOutcome: 'picked' } : line)),
  })

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tap = (name: string | RegExp) => userEvent.click(button(name))
const next = () => tap(/^(Skip|Next|Review)$/)
const pick = () => tap('Picked')
const alert = () => screen.getByRole('alert')
const noAlert = () => expect(screen.queryByRole('alert')).not.toBeInTheDocument()
const expectCard = (name: string) =>
  expect(screen.getByRole('heading', { name, level: 2 })).toBeInTheDocument()

/** Every pick waits, and ends as the test says. */
function holdPicks() {
  const waiting = new Map<
    number,
    { resolve: (o: ordersApi.OrderDetail) => void; reject: (e: Error) => void }
  >()
  vi.mocked(ordersApi.recordPicked).mockImplementation(
    (_, lineId) => new Promise((resolve, reject) => waiting.set(lineId, { resolve, reject })),
  )
  return {
    fails: (id: number) => act(async () => waiting.get(id)!.reject(new Error('offline'))),
    saves: (id: number) => act(async () => waiting.get(id)!.resolve(orderWithPicked(id))),
  }
}

let media: ReturnType<typeof installMatchMedia>
let picks: ReturnType<typeof holdPicks>

beforeEach(async () => {
  vi.resetAllMocks()
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(orderWithPicked())
  media = installMatchMedia(390)
  picks = holdPicks()
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findByRole('article')
})

/** Picks the first card and moves on before the save ends, which it then does not. */
async function failBehind() {
  await pick()
  await next()
  await picks.fails(1)
}

// 027: a pick that was not saved must be picked again, wherever the picker is by then.
describe('OrderDetailPage on a phone: a pick that could not be saved', () => {
  it('says so on its card, in place of what is next, and can be tried again', async () => {
    await pick()
    await picks.fails(1)
    expectCard('First Card')
    expect(alert()).toHaveTextContent(THIS_CARD)
    expect(screen.queryByText(/Same set/)).not.toBeInTheDocument()

    await pick()
    noAlert()
    await picks.saves(1)
    expectCard('Second Card')
    noAlert()
  })

  it('follows a picker who moved on, until they have opened that card and left it', async () => {
    await failBehind()
    expectCard('Second Card')
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
    await next()
    expect(alert()).toHaveTextContent("Couldn't save First Card.")

    await tap('Go to it')
    expectCard('First Card')
    expect(alert()).toHaveTextContent(THIS_CARD)
    expect(button('Picked')).toBeEnabled()

    await next()
    noAlert()
    expect(screen.getByText('0 of 3')).toBeInTheDocument()
  })

  it('is said on the final review too', async () => {
    await failBehind()
    await next()
    await next()
    const review = within(screen.getByRole('region', { name: 'Final review' }))
    expect(review.getByRole('alert')).toHaveTextContent("Couldn't save First Card.")
    await userEvent.click(review.getByRole('button', { name: 'Go to it' }))
    expect(alert()).toHaveTextContent(THIS_CARD)
  })

  it('is still said when it happened behind the order panel', async () => {
    await pick()
    await tap('Order details')
    await picks.fails(1)
    await tap('See the whole order')
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
  })

  it('is said one after another when several fail', async () => {
    await pick()
    await next()
    await pick()
    await next()
    await picks.fails(2)
    await picks.fails(1)

    expect(alert()).toHaveTextContent("Couldn't save Second Card.")
    await tap('Go to it')
    expect(alert()).toHaveTextContent(THIS_CARD)
    await next()
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
  })

  it('is still said while another card is being picked', async () => {
    await failBehind()
    await pick()
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
  })

  it('waits behind a finish that failed', async () => {
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    vi.mocked(ordersApi.finishOrder).mockRejectedValue(new Error('offline'))
    await failBehind()
    await next()
    await next()
    await tap(/^finish picking/i)
    expect(await screen.findByText("Couldn't finish this order. Try again.")).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await tap('Back to the cards')
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
  })

  it('outlives turning the phone, and is said on the list meanwhile', async () => {
    await failBehind()
    act(() => media.setWidth(844))
    expect(alert()).toHaveTextContent("Couldn't record that pick. Try refreshing the page.")
    act(() => media.setWidth(390))
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
  })

  it('is still said upright after something else is done on the list', async () => {
    await pick()
    await next()
    await pick()
    await next()
    await picks.fails(1)
    await picks.fails(2)

    act(() => media.setWidth(844))
    const third = within(screen.getByRole('article', { name: /Third Card/ }))
    await userEvent.click(third.getByRole('button', { name: 'Picked' }))
    noAlert()
    await picks.saves(3)
    noAlert()

    act(() => media.setWidth(390))
    expect(alert()).toHaveTextContent("Couldn't save First Card.")
    await tap('Go to it')
    await next()
    expect(alert()).toHaveTextContent(THIS_CARD)
  })

  it('is not said upright about a card since picked on the list', async () => {
    await failBehind()
    act(() => media.setWidth(844))
    const first = within(screen.getByRole('article', { name: /First Card/ }))
    await userEvent.click(first.getByRole('button', { name: 'Picked' }))
    await picks.saves(1)
    act(() => media.setWidth(390))
    noAlert()
  })
})
