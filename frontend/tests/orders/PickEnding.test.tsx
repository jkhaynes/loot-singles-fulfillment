import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dashboardApi from '../../src/features/dashboard/dashboardApi'
import { PickEnding } from '../../src/features/orders/PickEnding'
import * as ordersApi from '../../src/features/orders/ordersApi'
import type { LabelContent } from '../../src/features/orders/ordersApi'
import { buildDashboard, buildHeldOrder, readyCounts } from '../support/dashboard'
import { buildLabel } from '../support/labels'

vi.mock('../../src/features/dashboard/dashboardApi', () => ({ getDashboard: vi.fn() }))
vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  pickNextOrder: vi.fn(),
}))

// Both encoders measure text through a canvas 2D context, which jsdom does not implement — an
// environment limit, not a defect. What they draw is proven on real hardware by quickstart
// scenario 0 (T001) and by the E2E pass, neither of which runs in jsdom. These tests are about
// what the screen says, so the encoders are stubbed out of the way.
vi.mock('jsbarcode', () => ({ default: vi.fn() }))
vi.mock('qrcode-generator', () => ({
  default: () => ({ addData: vi.fn(), make: vi.fn(), createSvgTag: () => '<svg />' }),
}))

async function renderEnding(label: Partial<LabelContent>, ready = readyCounts(3, 3)) {
  vi.mocked(dashboardApi.getDashboard).mockResolvedValue(ready)
  const onStarted = vi.fn()
  render(
    <MemoryRouter>
      <PickEnding label={buildLabel(label)} customerName={null} onStarted={onStarted} />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1 })
  return { onStarted }
}

const started = (orderId: number): ordersApi.OrderClaimUpdate => ({
  orderId,
  tcgplayerOrderId: `ORDER-${orderId}`,
  status: 'inProgress',
  claimedByEmployeeId: 1,
  claimedByEmployeeName: 'Test Picker',
})
const button = (name: string) => screen.getByRole('button', { name })
const printed = () => screen.getByLabelText(/^(order|hold) label$/i)

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(window, 'print').mockImplementation(() => {})
})

describe('PickEnding: a finished order', () => {
  it('states the physical card count and nothing else countable', async () => {
    await renderEnding({ cardCount: 8 })

    expect(screen.getByRole('heading', { name: 'Pick complete' })).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(screen.getByText('cards in the sleeve')).toBeInTheDocument()
    // FR-004: a product count cannot be checked against a sleeve of loose cards, so it is
    // deliberately absent. This is a Product Owner decision, not an oversight.
    expect(screen.queryByText(/product/i)).not.toBeInTheDocument()
  })

  it('sends a pickup to the front desk', async () => {
    await renderEnding({ fulfillmentType: 'inStorePickup' })
    const place = screen.getByTestId('destination')
    expect(place).toHaveTextContent('Put it in thePickup binon the front desk')
    expect(printed()).toHaveTextContent('PICKUP')
    expect(printed()).not.toHaveTextContent(/SHIP|HOLD/)
  })

  it('sends a shipping order to be packed', async () => {
    await renderEnding({ fulfillmentType: 'shipping' })
    expect(screen.getByTestId('destination')).toHaveTextContent('Take it to theBackto be packed')
    expect(printed()).toHaveTextContent('SHIP')
    expect(printed()).not.toHaveTextContent(/PICKUP|HOLD/)
  })

  it('prints only when asked, and then moving on leads', async () => {
    await renderEnding({})
    // FR-005. A dialog that opens by itself covers the count the picker is meant to check.
    expect(window.print).not.toHaveBeenCalled()
    expect(button('Print label')).toHaveClass('btn--primary')
    expect(button('Next shipping order')).not.toHaveClass('btn--primary')

    await userEvent.click(button('Print label'))

    expect(window.print).toHaveBeenCalledTimes(1)
    expect(button('Print again')).not.toHaveClass('btn--primary')
    expect(button('Next shipping order')).toHaveClass('btn--primary')
  })
})

describe('PickEnding: an order that needs a manager', () => {
  const held: Partial<LabelContent> = {
    cardCount: 7,
    isHeld: true,
    unresolvedProducts: [
      { productName: 'Latias ex', issueType: 'cardNotFound' },
      { productName: 'Milotic ex', issueType: null },
    ],
  }

  it('says how many cards were pulled and what is wrong with the rest', async () => {
    await renderEnding(held)
    expect(screen.getByRole('heading', { name: 'Pick ended: needs a manager' })).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('cards pulled')).toBeInTheDocument()
    expect(screen.getByText('Latias ex: Card Not Found')).toBeInTheDocument()
    expect(screen.getByText('Milotic ex: Not looked at')).toBeInTheDocument()
  })

  it.each([
    ['inStorePickup', 'PICKUP', 'Not the pickup bin'],
    ['shipping', 'SHIP', 'Not with the orders to be packed'],
  ] as const)('sends a held %s order to the review area', async (fulfillmentType, mark, not) => {
    await renderEnding({ ...held, fulfillmentType })
    const place = screen.getByTestId('destination')
    expect(place).toHaveTextContent('Review area')
    expect(place).toHaveTextContent(not)
    expect(printed()).toHaveTextContent('HOLD')
    expect(printed()).toHaveTextContent(mark)
    expect(button('Print hold label')).toBeInTheDocument()
  })

  it('mentions set-aside cards only once something records them', async () => {
    // FR-046: printing "0 set aside" on every hold label would be worse than silence.
    await renderEnding(held)
    expect(screen.queryByText(/set aside/i)).not.toBeInTheDocument()
  })

  it('states the set-aside count once something records one', async () => {
    await renderEnding({ ...held, setAsideCount: 1 })
    expect(screen.getByText('1 card set aside with the order')).toBeInTheDocument()
  })
})

describe('PickEnding: the next order', () => {
  it.each([
    ['inStorePickup', 'Next pickup'],
    ['shipping', 'Next shipping order'],
  ] as const)('stays on the type being picked: %s', async (fulfillmentType, name) => {
    const { onStarted } = await renderEnding({ fulfillmentType })
    vi.mocked(ordersApi.pickNextOrder).mockResolvedValue(started(43))

    await userEvent.click(button(name))

    expect(ordersApi.pickNextOrder).toHaveBeenCalledWith(fulfillmentType)
    expect(onStarted).toHaveBeenCalledWith(43)
  })

  it('offers the other type when this one has run out', async () => {
    const { onStarted } = await renderEnding(
      { fulfillmentType: 'inStorePickup' },
      readyCounts(0, 6),
    )
    expect(await screen.findByText('That was the last pickup.')).toBeInTheDocument()
    expect(screen.getByText('6 shipping orders are ready to pick.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next pickup' })).not.toBeInTheDocument()

    vi.mocked(ordersApi.pickNextOrder).mockResolvedValue(started(44))
    await userEvent.click(button('Pick a shipping order'))
    expect(ordersApi.pickNextOrder).toHaveBeenCalledWith('shipping')
    expect(onStarted).toHaveBeenCalledWith(44)
  })

  it('says one order, not one orders', async () => {
    await renderEnding({ fulfillmentType: 'shipping' }, readyCounts(1, 0))
    expect(await screen.findByText('1 pickup is ready to pick.')).toBeInTheDocument()
    expect(button('Pick a pickup')).toBeInTheDocument()
  })

  it('offers Home when neither type has any left', async () => {
    await renderEnding({}, readyCounts(0, 0))
    expect(await screen.findByText('Nothing else is ready to pick.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('button', { name: /^(next|pick) / })).not.toBeInTheDocument()
  })

  it('says so when someone else took the last one first', async () => {
    const { onStarted } = await renderEnding({ fulfillmentType: 'shipping' })
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(new ordersApi.NoOrdersAvailableError())
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(readyCounts(2, 0))

    await userEvent.click(button('Next shipping order'))

    expect(await screen.findByText('That was the last shipping order.')).toBeInTheDocument()
    expect(screen.getByText('2 pickups are ready to pick.')).toBeInTheDocument()
    expect(onStarted).not.toHaveBeenCalled()
  })

  it('still offers the next order when it cannot tell how many are left', async () => {
    vi.mocked(dashboardApi.getDashboard).mockRejectedValue(new Error('down'))
    render(
      <MemoryRouter>
        <PickEnding label={buildLabel()} onStarted={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: 'Next shipping order' })).toBeEnabled()

    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(new Error('down'))
    await userEvent.click(button('Next shipping order'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't start the next order. Try again.",
    )
  })

  it('offers the other type when this one ran out and nothing is known about the rest', async () => {
    vi.mocked(dashboardApi.getDashboard).mockRejectedValue(new Error('down'))
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(new ordersApi.NoOrdersAvailableError())
    render(
      <MemoryRouter>
        <PickEnding label={buildLabel()} onStarted={vi.fn()} />
      </MemoryRouter>,
    )
    await userEvent.click(button('Next shipping order'))

    expect(await screen.findByText('That was the last shipping order.')).toBeInTheDocument()
    expect(screen.queryByText(/ready to pick/)).not.toBeInTheDocument()
    await userEvent.click(button('Pick a pickup'))
    expect(await screen.findByText('Nothing else is ready to pick.')).toBeInTheDocument()
  })

  it('leads to the order this person already holds', async () => {
    await renderEnding({})
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(
      new ordersApi.EmployeeHasActiveClaimError(7),
    )
    await userEvent.click(button('Next shipping order'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("You're already picking another order.")
    expect(alert).toHaveTextContent('Finish or release it first.')
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/orders/7')
  })

  // 026: the order was claimed after this screen loaded, so it has to be looked up again.
  it('names the order this person already holds', async () => {
    await renderEnding({})
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(
      buildDashboard({
        activeClaim: buildHeldOrder({ orderId: 7, customerName: 'Yuki Tanabe' }),
      }),
    )
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(
      new ordersApi.EmployeeHasActiveClaimError(7),
    )
    await userEvent.click(button('Next shipping order'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You're already picking Yuki Tanabe (HELD).",
    )
  })

  it('still leads to the held order when it cannot be looked up', async () => {
    await renderEnding({})
    vi.mocked(dashboardApi.getDashboard).mockRejectedValue(new Error('down'))
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(
      new ordersApi.EmployeeHasActiveClaimError(7),
    )
    await userEvent.click(button('Next shipping order'))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("You're already picking another order.")
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/orders/7')
  })
})
