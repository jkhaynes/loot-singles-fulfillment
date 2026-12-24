import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrdersPage } from '../../src/features/orders/OrdersPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { OrderAlreadyClaimedError } from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrders: vi.fn(),
  claimOrder: vi.fn(),
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

function renderPage() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders']}>
        <Routes>
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:orderId" element={<p>Order detail page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('OrdersPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  it('renders every returned order with identifier, actual status, type, and order time', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 1,
        tcgplayerOrderId: 'ORDER-100',
        status: 'ready',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
      {
        orderId: 2,
        tcgplayerOrderId: 'ORDER-200',
        status: 'picked',
        fulfillmentType: 'inStorePickup',
        orderedAt: null,
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])

    renderPage()

    const firstOrder = await screen.findByRole('article', { name: /ORDER-100/i })
    expect(within(firstOrder).getByText('Ready')).toBeInTheDocument()
    expect(within(firstOrder).getByText(/Aug 22/)).toBeInTheDocument()
    expect(within(firstOrder).getByText('Shipping')).toBeInTheDocument()
    const secondOrder = screen.getByRole('article', { name: /ORDER-200/i })
    expect(within(secondOrder).getByText('Picked')).toBeInTheDocument()
    expect(within(secondOrder).getByText('In-store pickup')).toBeInTheDocument()
    // No known order time means no time, never the import time (023).
    expect(secondOrder.querySelector('time')).toBeNull()
    expect(screen.queryByText('Imported')).not.toBeInTheDocument()
  })

  // 015-pick-completion T044: a claimed Needs Attention order must not read as plain In Progress
  // (FR-006, FR-008, FR-013) — that would hide an unresolved problem on the main order list.
  it('shows a claimed needs-attention order as Needs Attention, not In Progress', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 1,
        tcgplayerOrderId: 'FLAGGED-ORDER',
        status: 'needsAttention',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: 7,
        claimedByEmployeeName: 'Sam',
      },
      {
        orderId: 2,
        tcgplayerOrderId: 'WORKING-ORDER',
        status: 'inProgress',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: 7,
        claimedByEmployeeName: 'Sam',
      },
    ])

    renderPage()

    const flagged = await screen.findByRole('article', { name: /FLAGGED-ORDER/i })
    expect(within(flagged).getByText(/Needs Attention/)).toBeInTheDocument()
    expect(within(flagged).queryByText(/In Progress/)).not.toBeInTheDocument()

    const working = screen.getByRole('article', { name: /WORKING-ORDER/i })
    expect(within(working).getByText('In Progress · Picking by Sam')).toBeInTheDocument()
  })

  it('shows an unclaimed needs-attention order with a readable label', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 1,
        tcgplayerOrderId: 'RELEASED-FLAGGED',
        status: 'needsAttention',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])

    renderPage()

    const order = await screen.findByRole('article', { name: /RELEASED-FLAGGED/i })
    expect(within(order).getByText('Needs Attention')).toBeInTheDocument()
    expect(within(order).queryByText('needsAttention')).not.toBeInTheDocument()
  })

  // 015-pick-completion T064 (branch review BR-007, PO decision 2026-09-20): a claimed order
  // shows who holds it whatever its status — a Picked order keeps its claim (PO decision
  // 2026-09-19), so without this nobody can see who to ask about it.
  it('names the claimant on a claimed order whatever its status', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 1,
        tcgplayerOrderId: 'PICKED-CLAIMED',
        status: 'picked',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: 7,
        claimedByEmployeeName: 'Sam',
      },
      {
        orderId: 2,
        tcgplayerOrderId: 'FLAGGED-CLAIMED',
        status: 'needsAttention',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: 7,
        claimedByEmployeeName: 'Sam',
      },
      {
        orderId: 3,
        tcgplayerOrderId: 'PICKED-RELEASED',
        status: 'picked',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])

    renderPage()

    const claimedPicked = await screen.findByRole('article', { name: /PICKED-CLAIMED/i })
    expect(within(claimedPicked).getByText('Picked · Picking by Sam')).toBeInTheDocument()

    const claimedFlagged = screen.getByRole('article', { name: /FLAGGED-CLAIMED/i })
    expect(within(claimedFlagged).getByText('Needs Attention · Picking by Sam')).toBeInTheDocument()

    const released = screen.getByRole('article', { name: /PICKED-RELEASED/i })
    expect(within(released).getByText('Picked')).toBeInTheDocument()
    expect(within(released).queryByText(/Picking by/)).not.toBeInTheDocument()
  })

  it('links each order to its detail route', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 17,
        tcgplayerOrderId: 'ORDER-100',
        status: 'ready',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
      {
        orderId: 29,
        tcgplayerOrderId: 'ORDER-200',
        status: 'ready',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-21T14:30:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])

    renderPage()

    expect(await screen.findByRole('link', { name: 'ORDER-100' })).toHaveAttribute(
      'href',
      '/orders/17',
    )
    expect(screen.getByRole('link', { name: 'ORDER-200' })).toHaveAttribute('href', '/orders/29')
  })

  it('shows a clear empty state', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([])

    renderPage()

    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument()
  })

  it('loads the orders when tried again after a failure', async () => {
    vi.mocked(ordersApi.getOrders)
      .mockRejectedValueOnce(new Error('server unavailable'))
      .mockResolvedValue([])

    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a distinct error state when loading fails', async () => {
    vi.mocked(ordersApi.getOrders).mockRejectedValue(new Error('server unavailable'))

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.?t load orders/i)
    expect(screen.queryByText(/no orders yet/i)).not.toBeInTheDocument()
  })

  it('shows a Claim action for an unclaimed order and navigates to it on success', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 5,
        tcgplayerOrderId: 'ORDER-CLAIMABLE',
        status: 'ready',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])
    vi.mocked(ordersApi.claimOrder).mockResolvedValue({
      orderId: 5,
      tcgplayerOrderId: 'ORDER-CLAIMABLE',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Test Picker',
    })
    const user = userEvent.setup()

    renderPage()
    const order = await screen.findByRole('article', { name: /ORDER-CLAIMABLE/i })
    await user.click(within(order).getByRole('button', { name: /claim/i }))

    expect(ordersApi.claimOrder).toHaveBeenCalledWith(5)
    expect(await screen.findByText('Order detail page')).toBeInTheDocument()
  })

  it('hides the Claim action for an already-claimed order', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 6,
        tcgplayerOrderId: 'ORDER-ALREADY-CLAIMED',
        status: 'inProgress',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: 9,
        claimedByEmployeeName: 'Someone Else',
      },
    ])

    renderPage()

    const order = await screen.findByRole('article', { name: /ORDER-ALREADY-CLAIMED/i })
    expect(within(order).queryByRole('button', { name: /claim/i })).not.toBeInTheDocument()
  })

  it('shows an error message when claiming fails because it is already claimed', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      {
        orderId: 7,
        tcgplayerOrderId: 'ORDER-RACE-LOSS',
        status: 'ready',
        fulfillmentType: 'shipping',
        orderedAt: '2026-08-22T15:00:00Z',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      },
    ])
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new OrderAlreadyClaimedError('Sam'))
    const user = userEvent.setup()

    renderPage()
    const order = await screen.findByRole('article', { name: /ORDER-RACE-LOSS/i })
    await user.click(within(order).getByRole('button', { name: /claim/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/already claimed by Sam/i)
  })
})
