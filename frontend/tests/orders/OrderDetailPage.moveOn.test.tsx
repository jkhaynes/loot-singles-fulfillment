import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import type { OrderDetail, OrderLineDetail } from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { buildIssueLine, buildLine, buildOrder } from '../support/orderBuilders'
import { installMatchMedia } from '../support/matchMedia'
import type { MatchMediaController } from '../support/matchMedia'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const card = (name: string) => screen.findByRole('heading', { name, level: 2 })
const review = () => screen.findByRole('region', { name: 'Final review' })
const picked = () => screen.getByRole('button', { name: /^picked|^pulled all/i })
const next = () => screen.getByRole('button', { name: /^(Skip|Next|Review)$/ })
/** After the app moves the picker on, the record and finish buttons ignore taps for a moment. */
const tapsWorkAgain = () => act(() => new Promise((resolve) => setTimeout(resolve, 550)))

/** Opens the order on a phone, with a server that keeps what it is told. */
async function openOrder(lines: OrderLineDetail[]) {
  let order: OrderDetail = buildOrder({ lines })
  const record = (lineId: number, change: Partial<OrderLineDetail>) => {
    order = {
      ...order,
      lines: order.lines.map((line) => (line.id === lineId ? { ...line, ...change } : line)),
    }
    return order
  }
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
  vi.mocked(ordersApi.recordPicked).mockImplementation(async (_, lineId) =>
    record(lineId, { pickOutcome: 'picked', currentIssue: null }),
  )
  vi.mocked(ordersApi.reportIssue).mockImplementation(async (_, lineId) =>
    record(lineId, buildIssueLine({ ...order.lines.find((line) => line.id === lineId) })),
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
  await screen.findByRole('article')
}

/** Holds the next pick until told to let it through. */
function holdNextPick() {
  const save = vi.mocked(ordersApi.recordPicked).getMockImplementation()!
  let release = () => {}
  vi.mocked(ordersApi.recordPicked).mockImplementationOnce(async (...args) => {
    await new Promise<void>((resolve) => (release = resolve))
    return save(...args)
  })
  return () => act(async () => release())
}

const threeCards = () => [
  buildLine({ id: 1, set: 'Alpha', productName: 'First Card' }),
  buildLine({ id: 2, set: 'Alpha', productName: 'Second Card', quantity: 3 }),
  buildLine({ id: 3, set: 'Beta', productName: 'Third Card' }),
]

// 025: recording a pick is the last thing to do on a card, so it leads to the next one.
describe('OrderDetailPage on a phone — moving on after a pick', () => {
  let media: MatchMediaController

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
    media = installMatchMedia(390)
  })
  afterEach(() => media.restore())

  it('walks the order on picks alone, announces a new set, and ends on the review', async () => {
    await openOrder(threeCards())

    await userEvent.click(picked())
    await card('Second Card')
    expect(screen.queryByText(/^new set ·/i)).not.toBeInTheDocument()

    await tapsWorkAgain()
    await userEvent.click(screen.getByRole('button', { name: 'Pulled all 3' }))
    await card('Third Card')
    expect(screen.getByText('New set · 1 card')).toBeInTheDocument()

    await tapsWorkAgain()
    await userEvent.click(picked())
    await review()
    expect(ordersApi.finishOrder).not.toHaveBeenCalled()
  })

  it('passes over cards already picked or reported', async () => {
    await openOrder([
      buildLine({ id: 1, productName: 'First Card' }),
      buildLine({ id: 2, productName: 'Picked Card', pickOutcome: 'picked' }),
      buildIssueLine({ id: 3, productName: 'Reported Card' }),
      buildLine({ id: 4, productName: 'Fourth Card' }),
    ])

    await userEvent.click(picked())

    expect(await card('Fourth Card')).toBeInTheDocument()
  })

  it('returns to the review after picking a skipped card opened from it', async () => {
    const [first, ...rest] = threeCards()
    await openOrder([first, ...rest.map((line) => ({ ...line, pickOutcome: 'picked' as const }))])
    for (let step = 0; step < 3; step += 1) await userEvent.click(next())
    await userEvent.click(within(await review()).getByRole('button', { name: /First Card/ }))

    await userEvent.click(picked())

    expect(await review()).not.toHaveTextContent('Not looked at')
  })

  it('moves on from a card already picked without saving it again', async () => {
    const [first, ...rest] = threeCards()
    await openOrder([{ ...first, pickOutcome: 'picked' }, ...rest])

    await userEvent.click(screen.getByRole('button', { name: 'Picked ✓' }))

    await card('Second Card')
    expect(ordersApi.recordPicked).not.toHaveBeenCalled()
  })

  it('stays after a report, and moves on once it is resolved', async () => {
    await openOrder(threeCards())

    await userEvent.click(screen.getByRole('button', { name: 'Report issue' }))
    await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
    await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))
    const chip = await screen.findByRole('button', { name: /Card Not Found/ })
    expect(await card('First Card')).toBeInTheDocument()

    await userEvent.click(chip)
    await userEvent.click(screen.getByRole('button', { name: 'Resolved' }))

    await card('Second Card')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays on the card and says so when the pick cannot be saved', async () => {
    await openOrder(threeCards())
    vi.mocked(ordersApi.recordPicked).mockRejectedValueOnce(new Error('offline'))

    await userEvent.click(picked())

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't record that pick.")
    expect(await card('First Card')).toBeInTheDocument()
  })

  it('stays on a reported card when resolving it cannot be saved', async () => {
    const reported = buildIssueLine({ id: 1, set: 'Alpha', productName: 'First Card' })
    await openOrder([reported, ...threeCards().slice(1)])
    vi.mocked(ordersApi.recordPicked).mockRejectedValueOnce(new Error('offline'))

    await userEvent.click(screen.getByRole('button', { name: /Card Not Found/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Resolved' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't record that pick.")
    expect(await card('First Card')).toBeInTheDocument()
  })

  it.each([
    ['ahead', 2, 'Third Card'],
    ['to the review', 3, null],
  ])('leaves a picker who moved %s during the save where they went', async (_, steps, name) => {
    await openOrder(threeCards())
    const letItSave = holdNextPick()
    await userEvent.click(picked())
    for (let step = 0; step < steps; step += 1) await userEvent.click(next())

    await letItSave()

    await waitFor(() => expect(ordersApi.recordPicked).toHaveBeenCalledTimes(1))
    if (name) expect(await card(name)).toBeInTheDocument()
    else expect(await review()).toHaveTextContent('1 different card pulled')
  })

  it('ignores the second half of a double tap, then works again', async () => {
    await openOrder(threeCards())
    await userEvent.click(picked())
    await card('Second Card')

    fireEvent.click(picked())
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(1)

    await tapsWorkAgain()
    fireEvent.click(picked())
    await card('Third Card')
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['a card already picked', { pickOutcome: 'picked' as const }, 'Picked ✓'],
    ['a reported card', buildIssueLine({ id: 1 }), 'Next card'],
  ])('ignores the second half of a double tap on %s', async (_, change, button) => {
    const [first, ...rest] = threeCards()
    await openOrder([{ ...first, ...change, set: 'Alpha', productName: 'First Card' }, ...rest])

    await userEvent.click(screen.getByRole('button', { name: button }))
    await card('Second Card')
    fireEvent.click(picked())

    expect(ordersApi.recordPicked).not.toHaveBeenCalled()
  })

  it('does not pass a second reported card on a double tap', async () => {
    await openOrder([
      buildIssueLine({ id: 1, productName: 'First Card' }),
      buildIssueLine({ id: 2, productName: 'Second Card' }),
      buildLine({ id: 3, productName: 'Third Card' }),
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Next card' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next card' }))

    expect(await card('Second Card')).toBeInTheDocument()
  })

  describe('on a phone that can vibrate', () => {
    const vibrate = vi.fn()
    beforeEach(() => void Object.assign(navigator, { vibrate }))
    afterEach(() => void Reflect.deleteProperty(navigator, 'vibrate'))

    it('vibrates once a pick is saved, longer into a new set, and not for a card already picked', async () => {
      await openOrder([
        buildLine({ id: 1, set: 'Alpha', productName: 'First Card' }),
        buildLine({ id: 2, set: 'Alpha', productName: 'Second Card' }),
        buildLine({ id: 3, set: 'Beta', productName: 'Third Card' }),
      ])
      const letItSave = holdNextPick()
      await userEvent.click(picked())
      expect(vibrate).not.toHaveBeenCalled()

      await letItSave()
      await card('Second Card')
      expect(vibrate).toHaveBeenLastCalledWith(30)

      await tapsWorkAgain()
      await userEvent.click(picked())
      await card('Third Card')
      expect(vibrate).toHaveBeenLastCalledWith([30, 60, 30])

      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      await userEvent.click(screen.getByRole('button', { name: 'Picked ✓' }))
      await card('Third Card')
      expect(vibrate).toHaveBeenCalledTimes(2)
    })
  })

  it('does not finish the order on a double tap of the last card', async () => {
    vi.mocked(ordersApi.getOrderLabel).mockReturnValue(new Promise(() => {}))
    await openOrder([buildLine({ id: 1, productName: 'Only Card' })])
    await userEvent.click(picked())
    await review()
    const finish = () => screen.getByRole('button', { name: /finish/i })

    fireEvent.click(finish())
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()

    await tapsWorkAgain()
    fireEvent.click(finish())
    await waitFor(() => expect(ordersApi.getOrderLabel).toHaveBeenCalledTimes(1))
  })

  it('leaves a picker who turned the phone during the save where they went', async () => {
    await openOrder(threeCards())
    const letItSave = holdNextPick()
    await userEvent.click(picked())
    act(() => media.setWidth(844))
    act(() => media.setWidth(390))
    await userEvent.click(next())
    await userEvent.click(next())

    await letItSave()
    act(() => media.setWidth(844))
    act(() => media.setWidth(390))

    expect(await card('Third Card')).toBeInTheDocument()
  })

  it('records at once after moving by hand, even just after a pick', async () => {
    await openOrder(threeCards())

    await userEvent.click(picked())
    await card('Second Card')
    fireEvent.click(next())
    fireEvent.click(picked())

    expect(ordersApi.recordPicked).toHaveBeenLastCalledWith(1, 3)
    await review()
  })
})
