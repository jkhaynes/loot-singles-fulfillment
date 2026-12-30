import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrdersPage } from '../../src/features/orders/OrdersPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import {
  EmployeeHasActiveClaimError,
  OrderAlreadyClaimedError,
} from '../../src/features/orders/ordersApi'
import type { OrderListItem } from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { installMatchMedia } from '../support/matchMedia'
import type { MatchMediaController } from '../support/matchMedia'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrders: vi.fn(),
  claimOrder: vi.fn(),
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const ME = 1
const COMPUTER = 1280
const PHONE = 390

let nextId = 1
function order(tcgplayerOrderId: string, overrides: Partial<OrderListItem> = {}): OrderListItem {
  return {
    orderId: nextId++,
    tcgplayerOrderId,
    customerName: null,
    status: 'ready',
    fulfillmentType: 'shipping',
    cardCount: 4,
    orderedAt: '2026-08-22T15:00:00Z',
    claimedByEmployeeId: null,
    claimedByEmployeeName: null,
    ...overrides,
  }
}

const pickedBySam = { claimedByEmployeeId: 7, claimedByEmployeeName: 'Sam' }

const mixed = () => [
  order('SHIP-READY'),
  order('SHIP-FLAGGED', { status: 'needsAttention' }),
  order('PICKUP-READY', { fulfillmentType: 'inStorePickup' }),
  order('SHIP-PACKED', { status: 'packed' }),
]

let screenSize: MatchMediaController | undefined

async function renderPage(orders: OrderListItem[], width = COMPUTER, url = '/orders') {
  screenSize?.restore()
  screenSize = installMatchMedia(width)
  vi.mocked(ordersApi.getOrders).mockResolvedValue(orders)
  const view = render(
    <AuthProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:orderId" element={<p>Order detail page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument())
  return view
}

const row = (id: string) => screen.getByRole('article', { name: `Order ${id}` })
const shownOrders = () =>
  screen.queryAllByRole('article').map((item) => item.getAttribute('aria-label')?.slice(6))
const tab = (name: RegExp) => screen.getByRole('tab', { name })

describe('OrdersPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: ME,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  afterEach(() => screenSize?.restore())

  it('shows each order with its type, number of cards, order time and status', async () => {
    await renderPage([
      order('ORDER-100', { cardCount: 12 }),
      order('ORDER-200', { status: 'picked', fulfillmentType: 'inStorePickup', orderedAt: null }),
    ])

    const first = row('ORDER-100')
    expect(first).toHaveTextContent('Ready')
    expect(first).toHaveTextContent('Shipping')
    expect(first).toHaveTextContent(/Aug 22/)
    // How big an order is, is not a warning: more than one copy of one card is.
    const cards = within(first).getByText('12')
    expect(cards).not.toHaveClass('qty-high')
    expect(cards).not.toHaveAttribute('data-emphasis')

    const second = row('ORDER-200')
    expect(second).toHaveTextContent('Picked')
    expect(second).toHaveTextContent('In-store pickup')
    // No known order time means no time, never the import time (023).
    expect(second.querySelector('time')).toBeNull()
  })

  it.each([PHONE, COMPUTER])(
    'leads each row with the customer, then the order number, at %i px',
    async (width) => {
      await renderPage(
        [order('SHIP-1', { customerName: 'Priya Ramanathan' }), order('SHIP-2')],
        width,
      )

      const named = row('Priya Ramanathan (SHIP-1)')
      expect(within(named).getByRole('link', { name: 'Priya Ramanathan' })).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/orders\/\d+$/),
      )
      expect(within(named).getByText('SHIP-1')).toBeInTheDocument()
      expect(
        within(named).getByRole('button', { name: 'Claim Priya Ramanathan (SHIP-1)' }),
      ).toBeInTheDocument()

      // Without a name the number takes its place, and is not said twice.
      expect(within(row('SHIP-2')).getByRole('link', { name: 'SHIP-2' })).toBeInTheDocument()
      expect(within(row('SHIP-2')).getAllByText('SHIP-2')).toHaveLength(1)
    },
  )

  it('says "cards" on a phone, where there is no column heading', async () => {
    await renderPage([order('MANY', { cardCount: 12 }), order('ONE', { cardCount: 1 })], PHONE)
    expect(within(row('MANY')).getByText('12 cards')).toBeInTheDocument()
    expect(within(row('ONE')).getByText('1 card')).toBeInTheDocument()
    // The type is an icon only, to keep the row to two lines.
    expect(within(row('ONE')).getByTitle('Shipping')).toBeInTheDocument()
  })

  it('keeps the order the server sends: longest wait first', async () => {
    await renderPage([order('B'), order('A'), order('C')])
    expect(shownOrders()).toEqual(['B', 'A', 'C'])
  })

  it('says who is picking an order, and offers to resume your own', async () => {
    await renderPage([
      order('SAMS', { status: 'inProgress', ...pickedBySam }),
      order('MINE', {
        status: 'needsAttention',
        claimedByEmployeeId: ME,
        claimedByEmployeeName: 'Test Picker',
      }),
    ])

    expect(row('SAMS')).toHaveTextContent('Sam is picking')
    expect(within(row('SAMS')).queryByRole('button', { name: /claim/i })).not.toBeInTheDocument()
    expect(row('MINE')).toHaveTextContent("You're picking")
    expect(within(row('MINE')).getByRole('link', { name: 'Resume' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/orders\/\d+$/),
    )
  })

  // An unresolved issue stays visible while someone holds the order (015), and a picked order
  // says who to ask about it.
  it('says the status as well as who has the order when it is more than in progress', async () => {
    await renderPage([
      order('WORKING', { status: 'inProgress', ...pickedBySam }),
      order('FLAGGED', { status: 'needsAttention', ...pickedBySam }),
      order('PICKED', { status: 'picked', ...pickedBySam }),
    ])

    expect(within(row('WORKING')).getByText('Sam is picking')).toBeInTheDocument()
    expect(within(row('FLAGGED')).getByText('Needs Attention · Sam is picking')).toBeInTheDocument()
    expect(within(row('PICKED')).getByText('Picked · Sam is picking')).toBeInTheDocument()
  })

  it('offers no Claim on a packed order', async () => {
    await renderPage([order('DONE', { status: 'packed' })])
    expect(row('DONE')).toHaveTextContent('Packed')
    expect(within(row('DONE')).queryByRole('button', { name: /claim/i })).not.toBeInTheDocument()
  })

  it('links each order to its page', async () => {
    await renderPage([order('ORDER-100', { orderId: 1017 })])
    expect(screen.getByRole('link', { name: 'ORDER-100' })).toHaveAttribute('href', '/orders/1017')
  })

  describe('tabs and status filter', () => {
    it('counts the orders of each type and shows one type at a time', async () => {
      await renderPage(mixed())
      expect(tab(/^All/)).toHaveTextContent('4')
      expect(tab(/^In-store pickup/)).toHaveTextContent('1')
      expect(tab(/^Shipping/)).toHaveTextContent('3')
      expect(tab(/^All/)).toHaveAttribute('aria-selected', 'true')

      await userEvent.click(tab(/^In-store pickup/))
      expect(shownOrders()).toEqual(['PICKUP-READY'])
    })

    it('filters by status within the tab on a computer', async () => {
      await renderPage(mixed())
      await userEvent.click(tab(/^Shipping/))
      await userEvent.click(screen.getByRole('button', { name: 'Needs Attention' }))

      expect(shownOrders()).toEqual(['SHIP-FLAGGED'])
      expect(screen.getByRole('button', { name: 'Needs Attention' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      // The tabs still count every order they hold.
      expect(tab(/^Shipping/)).toHaveTextContent('3')
    })

    it('has one filter button on a phone, with every status and its count for the tab', async () => {
      await renderPage(mixed(), PHONE)
      expect(screen.queryByRole('button', { name: 'Needs Attention' })).not.toBeInTheDocument()
      await userEvent.click(tab(/^Shipping/))

      const filter = screen.getByRole('button', { name: /^Any status/ })
      expect(filter).toHaveAttribute('aria-pressed', 'false')
      await userEvent.click(filter)

      const panel = screen.getByRole('dialog', { name: 'Shipping: choose a status' })
      expect(
        within(panel)
          .getAllByRole('button')
          .map((choice) => choice.textContent),
      ).toEqual(['Any status3', 'Ready1', 'In Progress0', 'Needs Attention1', 'Picked0', 'Packed1'])

      await userEvent.click(within(panel).getByRole('button', { name: /^Packed/ }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(shownOrders()).toEqual(['SHIP-PACKED'])
      expect(screen.getByRole('button', { name: /^Packed/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    it('closes the phone panel without choosing when pressed outside it', async () => {
      await renderPage(mixed(), PHONE)
      await userEvent.click(screen.getByRole('button', { name: /^Any status/ }))
      await userEvent.click(screen.getByRole('dialog').parentElement!)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(shownOrders()).toHaveLength(4)
    })

    it('says when nothing matches, and goes back to any status', async () => {
      await renderPage(mixed())
      await userEvent.click(tab(/^In-store pickup/))
      await userEvent.click(screen.getByRole('button', { name: 'Needs Attention' }))
      expect(screen.getByText('No pickups are waiting for attention')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Show any status' }))
      expect(shownOrders()).toEqual(['PICKUP-READY'])
    })

    it('says when a type has no orders at all', async () => {
      await renderPage([order('ONLY-SHIPPING')])
      await userEvent.click(tab(/^In-store pickup/))
      expect(screen.getByText('No pickups')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Show any status' })).not.toBeInTheDocument()
    })

    it('opens on the tab and status in the address, and ignores ones it does not know', async () => {
      const { unmount } = await renderPage(
        mixed(),
        COMPUTER,
        '/orders?type=shipping&status=needsAttention',
      )
      expect(shownOrders()).toEqual(['SHIP-FLAGGED'])
      unmount()

      await renderPage(mixed(), COMPUTER, '/orders?type=nonsense&status=constructor')
      expect(shownOrders()).toHaveLength(4)
    })
  })

  it('shows a clear empty state', async () => {
    await renderPage([])
    expect(screen.getByText('No orders yet')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('says when loading fails, and loads the orders when tried again', async () => {
    vi.mocked(ordersApi.getOrders).mockRejectedValueOnce(new Error('server unavailable'))
    render(
      <AuthProvider>
        <MemoryRouter>
          <OrdersPage />
        </MemoryRouter>
      </AuthProvider>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load orders.")
    expect(screen.queryByText('No orders yet')).not.toBeInTheDocument()

    vi.mocked(ordersApi.getOrders).mockResolvedValue([])
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('claiming', () => {
    const claim = (id: string) =>
      userEvent.click(within(row(id)).getByRole('button', { name: `Claim ${id}` }))

    it('claims an order and opens it', async () => {
      vi.mocked(ordersApi.claimOrder).mockResolvedValue({
        orderId: 5,
        tcgplayerOrderId: 'FREE',
        status: 'inProgress',
        claimedByEmployeeId: ME,
        claimedByEmployeeName: 'Test Picker',
      })
      await renderPage([order('FREE', { orderId: 5 })])
      await claim('FREE')

      expect(ordersApi.claimOrder).toHaveBeenCalledWith(5)
      expect(await screen.findByText('Order detail page')).toBeInTheDocument()
    })

    it('says who has an order someone else just took, and shows it as theirs', async () => {
      await renderPage([order('RACE', { orderId: 5 })])
      vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderAlreadyClaimedError('Sam'))
      vi.mocked(ordersApi.getOrders).mockResolvedValue([
        order('RACE', { orderId: 5, status: 'inProgress', ...pickedBySam }),
      ])
      await claim('RACE')

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Sam just started RACE.')
      expect(alert).toHaveTextContent('Choose another order.')
      await waitFor(() => expect(row('RACE')).toHaveTextContent('Sam is picking'))
    })

    it('says which order you already hold', async () => {
      vi.mocked(ordersApi.claimOrder).mockRejectedValue(new EmployeeHasActiveClaimError(9))
      await renderPage([
        order('FREE'),
        order('HELD', {
          orderId: 9,
          status: 'inProgress',
          claimedByEmployeeId: ME,
          claimedByEmployeeName: 'Test Picker',
        }),
      ])
      await claim('FREE')

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent("You're already picking HELD.")
      expect(alert).toHaveTextContent('Finish or release it first.')
      expect(within(alert).getByRole('link', { name: 'HELD' })).toHaveAttribute('href', '/orders/9')
    })

    // 026
    it('names the customers of the order that was taken and the one you hold', async () => {
      vi.mocked(ordersApi.claimOrder).mockRejectedValueOnce(new OrderAlreadyClaimedError('Sam'))
      vi.mocked(ordersApi.claimOrder).mockRejectedValueOnce(new EmployeeHasActiveClaimError(9))
      await renderPage([
        order('FREE', { customerName: 'Marcus Oyelaran' }),
        order('HELD', {
          orderId: 9,
          customerName: 'Priya Ramanathan',
          status: 'inProgress',
          claimedByEmployeeId: ME,
          claimedByEmployeeName: 'Test Picker',
        }),
      ])
      const claimFree = () => userEvent.click(screen.getByRole('button', { name: /^Claim .*FREE/ }))
      await claimFree()
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Sam just started Marcus Oyelaran (FREE).',
        ),
      )

      await claimFree()
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          "You're already picking Priya Ramanathan (HELD).",
        ),
      )
    })

    it('drops the message when the tab or status changes', async () => {
      vi.mocked(ordersApi.claimOrder).mockRejectedValue(new Error('down'))
      await renderPage([order('FREE')])
      await claim('FREE')
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      await userEvent.click(tab(/^Shipping/))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()

      await claim('FREE')
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Ready' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('takes one claim at a time', async () => {
      vi.mocked(ordersApi.claimOrder).mockReturnValue(new Promise(() => {}))
      await renderPage([order('FIRST'), order('SECOND')])
      await claim('FIRST')
      expect(within(row('FIRST')).getByRole('button')).toHaveTextContent('Claiming…')
      expect(within(row('SECOND')).getByRole('button')).toBeDisabled()
    })

    it('says so when claiming fails for another reason', async () => {
      vi.mocked(ordersApi.claimOrder).mockRejectedValue(new Error('down'))
      await renderPage([order('FREE')])
      await claim('FREE')
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't claim FREE. Try again.")
    })
  })
})
