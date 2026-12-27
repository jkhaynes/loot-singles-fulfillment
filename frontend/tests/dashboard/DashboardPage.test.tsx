import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { DashboardPage } from '../../src/features/dashboard/DashboardPage'
import * as dashboardApi from '../../src/features/dashboard/dashboardApi'
import type { DashboardData, NextOrder } from '../../src/features/dashboard/dashboardApi'
import * as ordersApi from '../../src/features/orders/ordersApi'
import {
  EmployeeHasActiveClaimError,
  OrderAlreadyClaimedError,
  OrderNotFoundError,
} from '../../src/features/orders/ordersApi'
import { installMatchMedia } from '../support/matchMedia'
import type { MatchMediaController } from '../support/matchMedia'

vi.mock('../../src/features/dashboard/dashboardApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/dashboard/dashboardApi')>()
  return { ...actual, getDashboard: vi.fn() }
})

vi.mock('../../src/features/orders/ordersApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/features/orders/ordersApi')>()
  return { ...actual, claimOrder: vi.fn() }
})

const COMPUTER = 1280
const PHONE = 390

const nextPickup: NextOrder = {
  orderId: 11,
  tcgplayerOrderId: 'PICKUP-NEXT',
  customerName: null,
  fulfillmentType: 'inStorePickup',
  orderedAt: '2026-08-20T16:12:00Z',
  cardCount: 4,
  sets: ['Base Set', 'Jungle'],
}
const nextShipping: NextOrder = {
  orderId: 12,
  tcgplayerOrderId: 'SHIP-NEXT',
  customerName: null,
  fulfillmentType: 'shipping',
  orderedAt: null,
  cardCount: 1,
  sets: ['Alpha'],
}

function dashboard(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    hasOrders: true,
    readyToPick: {
      inStorePickup: { count: 4, next: nextPickup },
      shipping: { count: 1, next: nextShipping },
    },
    needsAttention: { count: 0, first: null },
    beingPicked: { count: 0, first: [] },
    waitingToBePacked: 0,
    activeClaim: null,
    importedTypes: ['inStorePickup', 'shipping'],
    ...overrides,
  }
}

const nothing = { count: 0, next: null }
const noPickups = {
  readyToPick: { inStorePickup: nothing, shipping: { count: 1, next: nextShipping } },
}

let screenSize: MatchMediaController | undefined

async function renderHome(data: DashboardData, width = COMPUTER, role = 'Picker') {
  screenSize?.restore()
  screenSize = installMatchMedia(width)
  vi.mocked(dashboardApi.getDashboard).mockResolvedValue(data)
  const view = render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={<DashboardPage employee={{ employeeId: 1, displayName: 'Jamie Lee', role }} />}
        />
        <Route path="/orders/:orderId" element={<p>Order detail page</p>} />
      </Routes>
    </MemoryRouter>,
  )
  await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument())
  return view
}

const lane = (name: string) => screen.getByRole('region', { name })
const tab = (name: RegExp) => screen.getByRole('tab', { name })
const startButtons = () => screen.queryAllByRole('button', { name: /^Start picking/ })

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
})
afterEach(() => screenSize?.restore())

describe('Home on a computer', () => {
  it('shows the next order of each type side by side, each ready to start', async () => {
    await renderHome(dashboard())

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Good .+, Jamie$/)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()

    const pickup = lane('In-store pickup')
    expect(pickup).toHaveTextContent('4 ready to pick')
    expect(within(pickup).getByRole('heading', { name: 'PICKUP-NEXT' })).toBeInTheDocument()
    expect(pickup).toHaveTextContent(/Ordered Aug 20/)
    expect(pickup).toHaveTextContent('4 cards')

    const shipping = lane('Shipping')
    expect(shipping).toHaveTextContent('1 ready to pick')
    expect(shipping).toHaveTextContent('1 card')
    // A time always means when the customer ordered. No time known, none shown.
    expect(shipping).not.toHaveTextContent('Ordered')
    expect(startButtons()).toHaveLength(2)
  })

  it('says when a type has nothing ready and still shows the other', async () => {
    await renderHome(dashboard(noPickups))

    const pickup = lane('In-store pickup')
    expect(pickup).toHaveTextContent('0 ready to pick')
    expect(pickup).toHaveTextContent('No pickups ready to pick')
    expect(within(pickup).getByRole('link', { name: 'Update orders' })).toHaveAttribute(
      'href',
      '/import',
    )
    expect(within(lane('Shipping')).getByRole('button')).toHaveTextContent('Start picking')
  })

  it("says when pickups aren't being imported, and who can change that", async () => {
    const off = dashboard({ ...noPickups, importedTypes: ['shipping'] })
    const { unmount } = await renderHome(off)
    expect(lane('In-store pickup')).toHaveTextContent(
      "In-store pickup orders aren't being imported right now. A manager can turn them on.",
    )
    expect(within(lane('In-store pickup')).queryByRole('link')).not.toBeInTheDocument()
    unmount()

    await renderHome(off, COMPUTER, 'ManagerAdmin')
    expect(lane('In-store pickup')).not.toHaveTextContent('A manager can turn them on')
    expect(
      within(lane('In-store pickup')).getByRole('link', { name: 'Go to Import' }),
    ).toHaveAttribute('href', '/import')
  })
})

describe('Home on a phone', () => {
  it('opens on pickups and shows the one next order with its sets', async () => {
    await renderHome(dashboard(), PHONE)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Home')
    expect(tab(/^All/)).toHaveTextContent('5')
    expect(tab(/^Pickup/)).toHaveTextContent('4')
    expect(tab(/^Shipping/)).toHaveTextContent('1')
    expect(tab(/^Pickup/)).toHaveAttribute('aria-selected', 'true')

    expect(screen.getByText('Next up')).toBeInTheDocument()
    expect(screen.getByText('PICKUP-NEXT')).toBeInTheDocument()
    expect(screen.getByText('From 2 sets: Base Set, Jungle')).toBeInTheDocument()
    expect(screen.getByText('3 more pickups after this one')).toBeInTheDocument()
    expect(screen.queryByText('SHIP-NEXT')).not.toBeInTheDocument()
    expect(startButtons()).toHaveLength(1)
  })

  it('says when the next order is the last of its type', async () => {
    await renderHome(dashboard(), PHONE)
    await userEvent.click(tab(/^Shipping/))
    expect(screen.getByText('SHIP-NEXT')).toBeInTheDocument()
    expect(screen.getByText('This is the last shipping order')).toBeInTheDocument()
  })

  it('shows both next orders under All, each with its own button', async () => {
    await renderHome(dashboard(), PHONE)
    await userEvent.click(tab(/^All/))
    expect(within(lane('In-store pickup')).getByRole('button')).toHaveTextContent('Start picking')
    expect(within(lane('Shipping')).getByRole('button')).toHaveTextContent('Start picking')
  })

  it('stays on the chosen tab when Home is opened again', async () => {
    const { unmount } = await renderHome(dashboard(), PHONE)
    await userEvent.click(tab(/^Shipping/))
    unmount()

    await renderHome(dashboard(), PHONE)
    expect(tab(/^Shipping/)).toHaveAttribute('aria-selected', 'true')
  })

  it('offers the other type when this one has nothing ready', async () => {
    await renderHome(dashboard(noPickups), PHONE)
    expect(screen.getByText('No pickups ready to pick')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'See 1 shipping order' }))
    expect(screen.getByText('SHIP-NEXT')).toBeInTheDocument()

    await userEvent.click(tab(/^All/))
    expect(screen.getByText('No pickups ready to pick')).toBeInTheDocument()
    expect(startButtons()).toHaveLength(1)
  })

  it('says when nothing of either type is ready', async () => {
    await renderHome(
      dashboard({ readyToPick: { inStorePickup: nothing, shipping: nothing } }),
      PHONE,
    )
    expect(screen.getByRole('link', { name: 'Update orders' })).toBeInTheDocument()

    await userEvent.click(tab(/^All/))
    expect(screen.getByText('Nothing ready to pick')).toBeInTheDocument()
    expect(startButtons()).toHaveLength(0)
  })
})

describe('Home: starting an order', () => {
  it('claims the order on the card and opens it', async () => {
    vi.mocked(ordersApi.claimOrder).mockResolvedValue({
      orderId: 12,
      tcgplayerOrderId: 'SHIP-NEXT',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Jamie Lee',
    })
    await renderHome(dashboard())
    await userEvent.click(within(lane('Shipping')).getByRole('button'))

    expect(ordersApi.claimOrder).toHaveBeenCalledWith(12)
    expect(await screen.findByText('Order detail page')).toBeInTheDocument()
  })

  it('says who got it first and shows the next one', async () => {
    await renderHome(dashboard())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderAlreadyClaimedError('Sam'))
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(
      dashboard({
        readyToPick: {
          inStorePickup: {
            count: 3,
            next: { ...nextPickup, orderId: 21, tcgplayerOrderId: 'PICKUP-AFTER' },
          },
          shipping: nothing,
        },
      }),
    )
    await userEvent.click(within(lane('In-store pickup')).getByRole('button'))

    expect(await screen.findByRole('heading', { name: 'PICKUP-AFTER' })).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Sam just started PICKUP-NEXT.')
    expect(alert).toHaveTextContent('The next one is ready below.')
  })

  it('keeps the taken order from being pressed again until the next one is here', async () => {
    await renderHome(dashboard())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderAlreadyClaimedError('Sam'))
    let finishLoading: (data: DashboardData) => void = () => {}
    vi.mocked(dashboardApi.getDashboard).mockReturnValue(
      new Promise((resolve) => (finishLoading = resolve)),
    )
    await userEvent.click(within(lane('Shipping')).getByRole('button'))
    await waitFor(() => expect(dashboardApi.getDashboard).toHaveBeenCalledTimes(2))

    // The card still shows the order Sam has, so nothing may call it the next one.
    startButtons().forEach((button) => expect(button).toBeDisabled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    finishLoading(dashboard(noPickups))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sam just started SHIP-NEXT.')
    startButtons().forEach((button) => expect(button).toBeEnabled())
  })

  it('does not promise a next one when that was the last', async () => {
    await renderHome(dashboard())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderAlreadyClaimedError('Sam'))
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(
      dashboard({
        readyToPick: {
          inStorePickup: { count: 4, next: nextPickup },
          shipping: nothing,
        },
      }),
    )
    await userEvent.click(within(lane('Shipping')).getByRole('button'))

    expect(await screen.findByText('No shipping orders ready to pick')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Choose another order.')
  })

  it('shows the next one when the order is gone', async () => {
    await renderHome(dashboard())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderNotFoundError())
    await userEvent.click(within(lane('Shipping')).getByRole('button'))

    expect(await screen.findByRole('alert')).toHaveTextContent('SHIP-NEXT can no longer be picked.')
    expect(dashboardApi.getDashboard).toHaveBeenCalledTimes(2)
  })

  it('offers to resume when an order turns out to be held already', async () => {
    await renderHome(dashboard())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new EmployeeHasActiveClaimError(42))
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(dashboard({ activeClaim: held }))
    await userEvent.click(within(lane('Shipping')).getByRole('button'))

    expect(await screen.findByRole('link', { name: 'Resume picking' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent("You're already picking HELD.")
  })

  // 026
  it('names the customers in its messages', async () => {
    const named = { ...nextShipping, customerName: 'Marcus Oyelaran' }
    await renderHome(
      dashboard({
        readyToPick: { inStorePickup: nothing, shipping: { count: 1, next: named } },
      }),
    )
    vi.mocked(ordersApi.claimOrder).mockRejectedValueOnce(new Error('down'))
    await userEvent.click(within(lane('Shipping')).getByRole('button'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't claim Marcus Oyelaran (SHIP-NEXT). Try again.",
    )

    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new EmployeeHasActiveClaimError(42))
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(
      dashboard({ activeClaim: { ...held, customerName: 'Priya Ramanathan' } }),
    )
    await userEvent.click(within(lane('Shipping')).getByRole('button'))
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        "You're already picking Priya Ramanathan (HELD).",
      ),
    )
  })

  it('says so when starting fails', async () => {
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new Error('down'))
    await renderHome(dashboard())
    await userEvent.click(within(lane('Shipping')).getByRole('button'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't claim SHIP-NEXT. Try again.",
    )
  })
})

const held = {
  orderId: 42,
  tcgplayerOrderId: 'HELD',
  customerName: null,
  fulfillmentType: 'shipping' as const,
  cardCount: 8,
  pulledCount: 3,
}

// 016-mobile-picking FR-026: a person holding an order is offered it back, not a fresh one.
describe.each([
  ['computer', COMPUTER],
  ['phone', PHONE],
])('Home while holding an order, on a %s', (_, width) => {
  it('offers only to resume it', async () => {
    await renderHome(dashboard({ activeClaim: held }), width)

    expect(screen.getByText("You're picking this order")).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'HELD' })).toBeInTheDocument()
    expect(screen.getByText('3 of 8 cards pulled')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Resume picking' })).toHaveAttribute(
      'href',
      '/orders/42',
    )
    expect(startButtons()).toHaveLength(0)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it("leads with the customer's name, with the order number under it", async () => {
    await renderHome(
      dashboard({ activeClaim: { ...held, customerName: 'Priya Ramanathan' } }),
      width,
    )

    expect(screen.getByRole('heading', { name: 'Priya Ramanathan' })).toBeInTheDocument()
    expect(screen.getByText('HELD')).toBeInTheDocument()
  })
})

describe.each([
  ['computer', COMPUTER],
  ['phone', PHONE],
])('Home: whose order is next, on a %s', (_, width) => {
  it('leads with the name, or with the number, once, without one', async () => {
    await renderHome(
      dashboard({
        readyToPick: {
          inStorePickup: { count: 4, next: { ...nextPickup, customerName: 'Priya Ramanathan' } },
          shipping: { count: 1, next: nextShipping },
        },
      }),
      width,
    )
    if (width === PHONE) await userEvent.click(tab(/^All/))

    const pickup = lane('In-store pickup')
    expect(within(pickup).getByRole('heading', { name: 'Priya Ramanathan' })).toBeInTheDocument()
    expect(within(pickup).getByText('PICKUP-NEXT')).toBeInTheDocument()
    expect(
      within(pickup).getByRole('button', {
        name: 'Start picking Priya Ramanathan (PICKUP-NEXT), In-store pickup',
      }),
    ).toBeInTheDocument()
    expect(within(lane('Shipping')).getAllByText('SHIP-NEXT')).toHaveLength(1)
  })
})

describe('Home: what else is going on', () => {
  it('links to what needs attention, is being picked and waits to be packed', async () => {
    await renderHome(
      dashboard({
        needsAttention: {
          count: 2,
          first: {
            tcgplayerOrderId: 'FLAGGED',
            customerName: 'Marcus Oyelaran',
            productName: 'Lightning Bolt (Foil)',
            issueType: 'cardNotFound',
          },
        },
        beingPicked: {
          count: 3,
          first: [
            {
              employeeId: 7,
              // Another Jamie Lee: who "you" is goes by employee, not by name (026).
              employeeName: 'Jamie Lee',
              tcgplayerOrderId: 'THEIRS',
              customerName: 'Priya Ramanathan',
            },
            {
              employeeId: 1,
              employeeName: 'Jamie Lee',
              tcgplayerOrderId: 'MINE',
              customerName: null,
            },
          ],
        },
        waitingToBePacked: 6,
      }),
    )

    const attention = screen.getByRole('link', { name: /^Needs attention/ })
    expect(attention).toHaveAttribute('href', '/orders?status=needsAttention')
    expect(attention).toHaveTextContent('Marcus Oyelaran · Lightning Bolt (Foil): Card Not Found')
    expect(attention).toHaveTextContent(/2$/)

    const picking = screen.getByRole('link', { name: /^Being picked/ })
    expect(picking).toHaveAttribute('href', '/orders?status=inProgress')
    // One line for each.
    expect(within(picking).getByText('Jamie Lee is picking Priya Ramanathan')).toBeInTheDocument()
    expect(within(picking).getByText('You are picking MINE')).toBeInTheDocument()
    expect(picking).toHaveTextContent(/3$/)

    const packing = screen.getByRole('link', { name: /^Waiting to be packed/ })
    expect(packing).toHaveAttribute('href', '/packing')
    expect(packing).toHaveTextContent(/6$/)
  })

  it('leaves no empty line when nobody is picking', async () => {
    await renderHome(dashboard())

    const picking = screen.getByRole('link', { name: /^Being picked/ })
    expect(picking.querySelector('br')).toBeNull()
  })

  it('says which product nobody looked at in an order that was finished anyway', async () => {
    await renderHome(
      dashboard({
        needsAttention: {
          count: 1,
          first: {
            tcgplayerOrderId: 'SHORT',
            customerName: null,
            productName: 'Mewtwo',
            issueType: null,
          },
        },
      }),
    )

    expect(screen.getByRole('link', { name: /^Needs attention/ })).toHaveTextContent(
      'SHORT · Mewtwo: Not looked at',
    )
  })

  it('points to Import when the store has no orders', async () => {
    await renderHome(
      dashboard({
        hasOrders: false,
        readyToPick: { inStorePickup: nothing, shipping: nothing },
      }),
    )
    expect(screen.getByText('No orders yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Import' })).toHaveAttribute('href', '/import')
    expect(screen.queryByText('Waiting to be packed')).not.toBeInTheDocument()
  })

  it('says when loading fails, and loads Home when tried again', async () => {
    screenSize = installMatchMedia(COMPUTER)
    vi.mocked(dashboardApi.getDashboard)
      .mockRejectedValueOnce(new Error('server unavailable'))
      .mockResolvedValue(dashboard())
    render(
      <MemoryRouter>
        <DashboardPage employee={{ employeeId: 1, displayName: 'Jamie', role: 'Picker' }} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load orders.")
    expect(screen.queryByText('No orders yet')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('PICKUP-NEXT')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
