import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { installMatchMedia } from '../support/matchMedia'
import { buildLabel } from '../support/labels'
import { buildLine, buildOrder, buildReleased, buildUnclaimedOrder } from '../support/orderBuilders'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
  releaseOrder: vi.fn(),
  claimOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))
// jsdom has no canvas to draw them on.
vi.mock('jsbarcode', () => ({ default: vi.fn() }))
vi.mock('qrcode-generator', () => ({
  default: () => ({ addData: vi.fn(), make: vi.fn(), createSvgTag: () => '<svg />' }),
}))

const card = (name: string) => screen.findByRole('heading', { name, level: 2 })
const review = () => screen.findByRole('region', { name: 'Final review' })
const picked = () => screen.getByRole('button', { name: 'Picked' })
const recording = () => screen.getByRole('button', { name: 'Saving…' })
const next = () => screen.getByRole('button', { name: /^(Skip|Next|Review)$/ })
const back = () => screen.getByRole('button', { name: 'Back', exact: true })
const row = (name: string) => within(screen.getByRole('article', { name: `Product ${name}` }))

const names = ['First Card', 'Second Card', 'Third Card']
/** The order as the server holds it once these lines are picked. */
const orderWithPicked = (...lineIds: number[]) =>
  buildOrder({
    lines: names.map((productName, index) =>
      buildLine({
        id: index + 1,
        productName,
        pickOutcome: lineIds.includes(index + 1) ? 'picked' : null,
      }),
    ),
  })

async function openOrder() {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findAllByRole('article')
}

/** Every pick waits for its reply, which arrives when the test says so. */
function holdPicks() {
  const replies = new Map<number, (order: ordersApi.OrderDetail) => void>()
  vi.mocked(ordersApi.recordPicked).mockImplementation(
    (_, lineId) => new Promise((resolve) => replies.set(lineId, resolve)),
  )
  return (lineId: number, order: ordersApi.OrderDetail) =>
    act(async () => replies.get(lineId)!(order))
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(orderWithPicked())
})

// 027: a slow connection never holds the picker up, and never mixes two cards up.
describe('OrderDetailPage on a phone: saving more than one card', () => {
  beforeEach(() => installMatchMedia(390))

  it('marks each card being saved, and no other', async () => {
    holdPicks()
    await openOrder()

    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(picked())
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(2)
    expect(recording()).toBeDisabled()

    await userEvent.click(next())
    expect(picked()).toBeEnabled()
    await userEvent.click(back())
    await userEvent.click(back())
    await card('First Card')
    expect(recording()).toBeDisabled()
  })

  it.each([
    ['in order', [1, 2]],
    ['out of order', [2, 1]],
  ])('keeps both cards picked when the replies arrive %s', async (_, arrivals) => {
    const reply = holdPicks()
    await openOrder()
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(next())

    // The server saved the first card, then the second.
    const saved = { 1: orderWithPicked(1), 2: orderWithPicked(1, 2) }
    for (const lineId of arrivals) await reply(lineId, saved[lineId as 1 | 2])

    expect(await review()).toHaveTextContent('2 different cards pulled · 1 not looked at')
  })

  it('chooses the next card from the order as it now stands', async () => {
    const reply = holdPicks()
    await openOrder()
    await userEvent.click(next())
    await userEvent.click(picked())
    await userEvent.click(back())
    await userEvent.click(picked())

    // The server saved the first card, then the second, whose reply overtook it.
    await reply(2, orderWithPicked(1, 2))
    await reply(1, orderWithPicked(1))

    expect(await card('Third Card')).toBeInTheDocument()
  })

  it('finishes only once every save has ended', async () => {
    const reply = holdPicks()
    vi.mocked(ordersApi.getOrderLabel).mockReturnValue(new Promise(() => {}))
    await openOrder()
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(next())
    await userEvent.click(screen.getByRole('button', { name: /finish/i }))

    await reply(2, orderWithPicked(1, 2))
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()

    await reply(1, orderWithPicked(1))
    await waitFor(() => expect(ordersApi.getOrderLabel).toHaveBeenCalledTimes(1))
  })
})

describe('OrderDetailPage on a computer: saving more than one card', () => {
  beforeEach(() => installMatchMedia(1280))

  it('turns off only the rows being saved', async () => {
    holdPicks()
    await openOrder()

    await userEvent.click(row('First Card').getByRole('button', { name: 'Picked' }))
    await userEvent.click(row('Second Card').getByRole('button', { name: 'Picked' }))

    expect(row('First Card').getByRole('button', { name: 'Picked' })).toBeDisabled()
    expect(row('Second Card').getByRole('button', { name: 'Picked' })).toBeDisabled()
    expect(row('Third Card').getByRole('button', { name: 'Picked' })).toBeEnabled()
  })

  it('keeps a report being written for one card when another is saved', async () => {
    const reply = holdPicks()
    await openOrder()
    await userEvent.click(row('First Card').getByRole('button', { name: 'Picked' }))
    await userEvent.click(row('Second Card').getByRole('button', { name: 'Report issue' }))
    await userEvent.type(screen.getByLabelText('Note (optional)'), 'Corner bent')

    await reply(1, orderWithPicked(1))

    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Corner bent')
  })
})

// 027: trying again can never work, so the page shows who has the order instead.
describe.each([
  ['a phone', 390],
  ['a computer', 1280],
])('OrderDetailPage on %s: an order taken from its picker', (_, width) => {
  const lost = new ordersApi.NotYourClaimError()
  const ROBINS = 'Robin is picking this order.'

  /** Opens the order, which a manager then gives to Robin. */
  async function openLostOrder() {
    await openOrder()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...orderWithPicked(),
      claimedByEmployeeId: 2,
      claimedByEmployeeName: 'Robin',
    })
  }

  async function expectRobins() {
    expect(await screen.findByText(ROBINS)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Picked' })).not.toBeInTheDocument()
  }

  beforeEach(() => installMatchMedia(width))

  it('shows who has it when a pick is refused', async () => {
    vi.mocked(ordersApi.recordPicked).mockRejectedValue(lost)
    await openLostOrder()
    await userEvent.click(screen.getAllByRole('button', { name: 'Picked' })[0])
    await expectRobins()
  })

  it('shows who has it when a report is refused', async () => {
    vi.mocked(ordersApi.reportIssue).mockRejectedValue(lost)
    await openLostOrder()
    await userEvent.click(screen.getAllByRole('button', { name: 'Report issue' })[0])
    await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))
    await expectRobins()
  })

  it('shows who has it when finishing is refused', async () => {
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    vi.mocked(ordersApi.finishOrder).mockRejectedValue(lost)
    await openLostOrder()
    if (width === 390) for (let step = 0; step < 3; step += 1) await userEvent.click(next())
    await userEvent.click(screen.getByRole('button', { name: /^finish picking/i }))
    await expectRobins()
  })

  it('shows who has it when releasing is refused', async () => {
    vi.mocked(ordersApi.releaseOrder).mockRejectedValue(lost)
    await openLostOrder()
    if (width === 390) await userEvent.click(screen.getByRole('button', { name: 'Order details' }))
    await userEvent.click(screen.getByRole('button', { name: /^Release/ }))
    await expectRobins()
  })

  it('offers to claim it when nobody has it', async () => {
    vi.mocked(ordersApi.recordPicked).mockRejectedValue(lost)
    await openOrder()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder())
    await userEvent.click(screen.getAllByRole('button', { name: 'Picked' })[0])
    expect(await screen.findByRole('button', { name: 'Claim' })).toBeInTheDocument()
  })

  it('says it was packed, and shows it as it is now', async () => {
    vi.mocked(ordersApi.recordPicked).mockRejectedValue(new ordersApi.OrderAlreadyPackedError())
    await openOrder()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder({ status: 'packed' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Picked' })[0])
    expect(await screen.findByLabelText('Order status: Packed')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('can no longer be picked.')
    expect(screen.queryByRole('button', { name: 'Picked' })).not.toBeInTheDocument()
  })
})

it('stops finishing when a pick still being saved turns out to be refused', async () => {
  installMatchMedia(390)
  let refuse: (error: Error) => void = () => {}
  vi.mocked(ordersApi.recordPicked).mockReturnValue(new Promise((_, reject) => (refuse = reject)))
  vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderNotStartedError())
  await openOrder()
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder())
  await userEvent.click(picked())
  for (let step = 0; step < 3; step += 1) await userEvent.click(next())
  await userEvent.click(screen.getByRole('button', { name: /^finish picking/i }))

  await act(async () => refuse(new ordersApi.NotYourClaimError()))

  await screen.findByRole('button', { name: 'Claim' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()
})

it.each([
  ['fails', new Error('offline')],
  ['is refused too', new ordersApi.NotYourClaimError()],
])('ignores an older save that %s once the order has been read again', async (_, error) => {
  installMatchMedia(1280)
  const refusals: ((error: Error) => void)[] = []
  vi.mocked(ordersApi.recordPicked).mockImplementation(
    () => new Promise((_resolve, reject) => refusals.push(reject)),
  )
  await openOrder()
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder())
  await userEvent.click(row('First Card').getByRole('button', { name: 'Picked' }))
  await userEvent.click(row('Second Card').getByRole('button', { name: 'Picked' }))
  await act(async () => refusals[0](new ordersApi.NotYourClaimError()))
  await screen.findByRole('button', { name: 'Claim' })

  await act(async () => refusals[1](error))

  expect(screen.getByRole('button', { name: 'Claim' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(ordersApi.getOrderDetail).toHaveBeenCalledTimes(2)
})

it('drops the message about an earlier failure when the claim turns out to be lost', async () => {
  installMatchMedia(1280)
  await openOrder()
  let refuse: (error: Error) => void = () => {}
  vi.mocked(ordersApi.recordPicked)
    .mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)))
    .mockRejectedValueOnce(new Error('offline'))
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder())
  await userEvent.click(row('First Card').getByRole('button', { name: 'Picked' }))
  await userEvent.click(row('Second Card').getByRole('button', { name: 'Picked' }))
  await screen.findByRole('alert')

  await act(async () => refuse(new ordersApi.NotYourClaimError()))

  await screen.findByRole('button', { name: 'Claim' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('opens no report form when an order lost while reporting is claimed again', async () => {
  installMatchMedia(1280)
  vi.mocked(ordersApi.reportIssue).mockRejectedValue(new ordersApi.NotYourClaimError())
  vi.mocked(ordersApi.claimOrder).mockResolvedValue({
    ...buildReleased(),
    status: 'inProgress',
    claimedByEmployeeId: 1,
    claimedByEmployeeName: 'Sam',
  })
  await openOrder()
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
    buildUnclaimedOrder({ lines: [buildLine({ id: 1, productName: 'First Card' })] }),
  )
  await userEvent.click(row('First Card').getByRole('button', { name: 'Report issue' }))
  await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))

  await userEvent.click(await screen.findByRole('button', { name: 'Claim' }))

  expect(await screen.findByRole('button', { name: 'Picked' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Issue type')).not.toBeInTheDocument()
})

// 027: finishing would send the order to a manager, and lose what a failed report said.
describe('OrderDetailPage: a save that fails while the order is finishing', () => {
  let fail: () => void
  const held = () => new Promise<never>((_, reject) => (fail = () => reject(new Error('offline'))))
  const finishButton = () => screen.getByRole('button', { name: /^finish picking/i })
  const finish = () => userEvent.click(finishButton())

  beforeEach(() => {
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    // Not in jsdom. The browser test checks where the page ends up.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  function expectNotFinished() {
    expect(finishButton()).toBeEnabled()
    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()
    expect(ordersApi.finishOrder).not.toHaveBeenCalled()
  }

  it('stops the finish on a phone, and leads to the card to pick it again', async () => {
    installMatchMedia(390)
    vi.mocked(ordersApi.recordPicked).mockImplementationOnce(held)
    await openOrder()
    await userEvent.click(picked())
    for (let step = 0; step < 3; step += 1) await userEvent.click(next())
    await finish()
    await act(async () => fail())

    expect(within(await review()).getByRole('alert')).toHaveTextContent("Couldn't save First Card.")
    expectNotFinished()

    vi.mocked(ordersApi.recordPicked).mockResolvedValue(orderWithPicked(1))
    await userEvent.click(screen.getByRole('button', { name: 'Go to it' }))
    await userEvent.click(picked())
    await card('Second Card')
    await userEvent.click(next())
    await userEvent.click(next())
    await finish()
    expect(await screen.findByRole('heading', { name: 'Pick complete' })).toBeInTheDocument()
  })

  it('says so on a phone even when another pick was saved meanwhile', async () => {
    installMatchMedia(390)
    let save: () => void = () => {}
    vi.mocked(ordersApi.recordPicked)
      .mockImplementationOnce(held)
      .mockReturnValueOnce(new Promise((resolve) => (save = () => resolve(orderWithPicked(2)))))
    await openOrder()
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(picked())
    await userEvent.click(next())
    await userEvent.click(next())
    await finish()
    await act(async () => save())
    await act(async () => fail())

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save First Card.")
    expectNotFinished()
  })

  it('stops the finish on a computer when a pick fails', async () => {
    installMatchMedia(1280)
    vi.mocked(ordersApi.recordPicked).mockImplementation(held)
    await openOrder()
    await userEvent.click(row('First Card').getByRole('button', { name: 'Picked' }))
    await finish()
    await act(async () => fail())

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't record that pick. Try again.")
    expectNotFinished()
  })

  it('stops the finish on a computer when a report fails, and keeps what was typed', async () => {
    installMatchMedia(1280)
    vi.mocked(ordersApi.reportIssue).mockImplementation(held)
    await openOrder()
    await userEvent.click(row('First Card').getByRole('button', { name: 'Report issue' }))
    await userEvent.type(screen.getByLabelText('Note (optional)'), 'Corner bent')
    await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))
    await finish()
    await act(async () => fail())

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't report that issue. Try again.")
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Corner bent')
    expectNotFinished()
  })

  it('still finishes after a failure the picker had already seen', async () => {
    installMatchMedia(390)
    vi.mocked(ordersApi.recordPicked).mockRejectedValue(new Error('offline'))
    await openOrder()
    await userEvent.click(picked())
    await screen.findByRole('alert')
    // Straight to the review: leaving the card would forget its failure before finishing does.
    await userEvent.click(screen.getByRole('button', { name: 'Order details' }))
    await userEvent.click(screen.getByRole('button', { name: 'See the whole order' }))
    await finish()

    await screen.findByRole('heading', { name: 'Pick complete' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
