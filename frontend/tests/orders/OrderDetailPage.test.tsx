import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import {
  buildIssueLine,
  buildLine,
  buildMultiGameLines,
  buildReleased,
} from '../support/orderBuilders'
import { installMatchMedia } from '../support/matchMedia'
import { buildDeletionCheck } from '../support/deletion'
import * as deletionApi from '../../src/features/orders/deletionApi'
import { buildLabel } from '../support/labels'
import { readyCounts } from '../support/dashboard'
import * as dashboardApi from '../../src/features/dashboard/dashboardApi'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
  releaseOrder: vi.fn(),
  finishOrder: vi.fn(),
  claimOrder: vi.fn(),
  forceReleaseOrder: vi.fn(),
  getOrderLabel: vi.fn(),
  pickNextOrder: vi.fn(),
}))

vi.mock('../../src/features/orders/deletionApi', () => ({
  checkDeletion: vi.fn(),
  deleteOrders: vi.fn(),
}))

vi.mock('../../src/features/dashboard/dashboardApi', () => ({ getDashboard: vi.fn() }))

// Both encoders measure text through a canvas 2D context, which jsdom does not implement.
vi.mock('jsbarcode', () => ({ default: vi.fn() }))
vi.mock('qrcode-generator', () => ({
  default: () => ({ addData: vi.fn(), make: vi.fn(), createSvgTag: () => '<svg />' }),
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

function line(
  id: number,
  productName: string,
  pickOutcome: ordersApi.PickOutcome | null,
): ordersApi.OrderLineDetail {
  return {
    id,
    pickOutcome,
    productName,
    productLine: 'Pokemon',
    set: 'Base Set',
    collectorNumber: `#${id}`,
    rarity: null,
    variant: null,
    condition: 'Near Mint',
    quantity: 1,
    imageUrl: null,
    currentIssue: null,
  }
}

function claimedOrder(lines: ordersApi.OrderLineDetail[]): ordersApi.OrderDetail {
  return {
    orderId: 42,
    tcgplayerOrderId: 'ORDER-DETAIL-42',
    status: 'inProgress',
    fulfillmentType: 'shipping',
    orderedAt: null,
    lines,
    claimedByEmployeeId: 1,
    claimedByEmployeeName: 'Test Picker',
  }
}

function renderPage(orderId = 42) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[`/orders/${orderId}`]}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/orders" element={<p>Browse Orders list</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('OrderDetailPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  it('renders the order identifier and every line field, omitting a missing variant', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          productName: 'Genesect ex',
          productLine: 'Pokemon',
          set: 'SV: Black Bolt',
          collectorNumber: '#067/086',
          rarity: 'Double Rare',
          variant: 'Holofoil',
          condition: 'Near Mint',
          quantity: 3,
          imageUrl: null,
        },
        {
          productName: 'Pikachu',
          productLine: 'Pokemon',
          set: 'Base Set',
          collectorNumber: '#025/102',
          rarity: null,
          variant: null,
          condition: 'Lightly Played',
          quantity: 1,
          imageUrl: null,
        },
      ],
    })

    renderPage()

    expect(await screen.findByRole('heading', { name: /ORDER-DETAIL-42/i })).toBeInTheDocument()
    // The game and set belong to the group, once, not to each card in it.
    expect(screen.getByRole('group', { name: 'Pokemon · SV: Black Bolt' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Pokemon · Base Set' })).toBeInTheDocument()
    const genesect = screen.getByRole('article', { name: /Genesect ex/i })
    expect(within(genesect).getByText('#067/086')).toBeInTheDocument()
    expect(within(genesect).getByText('Double Rare')).toBeInTheDocument()
    expect(within(genesect).getByText('Holofoil')).toBeInTheDocument()
    expect(within(genesect).getByText('Near Mint')).toBeInTheDocument()
    expect(within(genesect).getByText('3')).toBeInTheDocument()

    const pikachu = screen.getByRole('article', { name: /Pikachu/i })
    expect(within(pikachu).getByText('#025/102')).toBeInTheDocument()
    expect(within(pikachu).getByText('Lightly Played')).toBeInTheDocument()
    expect(within(pikachu).getByText('1')).toBeInTheDocument()
    expect(within(pikachu).queryByText(/variant/i)).not.toBeInTheDocument()
    expect(within(pikachu).queryByText(/rarity/i)).not.toBeInTheDocument()
  })

  it('emphasizes a multi-quantity line without repeating its quantity', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          productName: 'Genesect ex',
          productLine: 'Pokemon',
          set: 'SV: Black Bolt',
          collectorNumber: '#067/086',
          rarity: 'Double Rare',
          variant: 'Holofoil',
          condition: 'Near Mint',
          quantity: 4,
          imageUrl: null,
        },
        {
          productName: 'Pikachu',
          productLine: 'Pokemon',
          set: 'Base Set',
          collectorNumber: '#025/102',
          rarity: null,
          variant: null,
          condition: 'Near Mint',
          quantity: 1,
          imageUrl: null,
        },
      ],
    })

    renderPage()

    const genesect = await screen.findByRole('article', { name: /Genesect ex/i })
    const emphasizedQuantity = within(genesect).getByText('4')
    expect(emphasizedQuantity).toHaveAttribute('data-emphasis', 'high')
    expect(within(genesect).getAllByText('4')).toHaveLength(1)

    const pikachu = screen.getByRole('article', { name: /Pikachu/i })
    expect(within(pikachu).getByText('1')).not.toHaveAttribute('data-emphasis')
    expect(within(pikachu).queryByText('×1')).not.toBeInTheDocument()
  })

  it('renders the status of an order nobody holds alongside its identifier', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
      lines: [
        {
          productName: 'Pikachu',
          productLine: 'Pokemon',
          set: 'Base Set',
          collectorNumber: '#025/102',
          rarity: null,
          variant: null,
          condition: 'Lightly Played',
          quantity: 1,
          imageUrl: null,
        },
      ],
    })

    renderPage()

    const heading = await screen.findByRole('heading', { name: /ORDER-DETAIL-42/i })
    const header = heading.closest('header')
    expect(header).not.toBeNull()
    expect(within(header as HTMLElement).getByText('Ready')).toBeInTheDocument()
    expect(screen.getByLabelText('Order status: Ready')).toBeInTheDocument()
  })

  // 015-pick-completion T017: per-line Picked action and position indicator (US1 AC1, AC3).
  it('shows how many lines are confirmed and records a pick for the claim holder', async () => {
    const order = claimedOrder([
      line(1, 'Genesect ex', 'picked'),
      line(2, 'Pikachu', null),
      line(3, 'Charizard', null),
    ])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.recordPicked).mockResolvedValue({
      ...order,
      lines: [order.lines[0], { ...order.lines[1], pickOutcome: 'picked' }, order.lines[2]],
    })

    renderPage()

    expect(await screen.findByText(/1 of 3 cards pulled/)).toBeInTheDocument()
    const pikachu = screen.getByRole('article', { name: /Pikachu/i })
    await userEvent.click(within(pikachu).getByRole('button', { name: 'Picked' }))

    expect(ordersApi.recordPicked).toHaveBeenCalledWith(42, 2)
    expect(await screen.findByText(/2 of 3 cards pulled/)).toBeInTheDocument()
    expect(within(pikachu).getByRole('button', { name: 'Picked' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('shows no status line on your own order, before or after the last line is confirmed', async () => {
    const order = claimedOrder([line(1, 'Pikachu', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.recordPicked).mockResolvedValue({
      ...order,
      status: 'picked',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [{ ...order.lines[0], pickOutcome: 'picked' }],
    })

    renderPage()

    expect(await screen.findByText(/0 of 1 card pulled/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Order status/)).not.toBeInTheDocument()
    expect(screen.queryByText(/is picking this order/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Picked' }))

    expect(await screen.findByText(/1 of 1 card pulled/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Order status/)).not.toBeInTheDocument()
  })

  it('does not offer the Picked action to someone who does not hold the claim', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([line(1, 'Pikachu', null)]),
      claimedByEmployeeId: 99,
      claimedByEmployeeName: 'Someone Else',
    })

    renderPage()

    await screen.findByRole('article', { name: /Pikachu/i })
    expect(screen.queryByRole('button', { name: 'Picked' })).not.toBeInTheDocument()
  })

  // 015-pick-completion T018: a confirmed line stays revisable while the claim is held (US1 AC4).
  it('lets the claim holder re-record an already-picked line', async () => {
    const order = claimedOrder([line(1, 'Pikachu', 'picked'), line(2, 'Charizard', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.recordPicked).mockResolvedValue(order)

    renderPage()

    const pikachu = await screen.findByRole('article', { name: /Pikachu/i })
    const button = within(pikachu).getByRole('button', { name: 'Picked' })
    expect(button).toBeEnabled()
    await userEvent.click(button)

    expect(ordersApi.recordPicked).toHaveBeenCalledWith(42, 1)
  })

  it('shows an error and keeps the line unconfirmed when recording a pick fails', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder([line(1, 'Pikachu', null)]))
    vi.mocked(ordersApi.recordPicked).mockRejectedValue(new Error('network'))

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Picked' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.?t record/i)
    expect(screen.getByText(/0 of 1 card pulled/)).toBeInTheDocument()
  })

  // 015-pick-completion T030: inline report-issue form per line (US2 AC1).
  it('reports an issue from an inline form and shows the order needing attention', async () => {
    const order = claimedOrder([line(1, 'Pikachu', null), line(2, 'Charizard', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.reportIssue).mockResolvedValue({
      ...order,
      status: 'needsAttention',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          ...order.lines[0],
          pickOutcome: 'hasIssue',
          currentIssue: {
            issueType: 'insufficientQuantity',
            requiredQuantity: 3,
            foundQuantity: 1,
            note: 'Only one left',
            reportedByEmployeeName: 'Test Picker',
            reportedAt: '2026-09-19T12:00:00Z',
          },
        },
        order.lines[1],
      ],
    })

    renderPage()

    const pikachu = await screen.findByRole('article', { name: /Pikachu/i })
    await userEvent.click(within(pikachu).getByRole('button', { name: 'Report issue' }))

    await userEvent.selectOptions(
      within(pikachu).getByLabelText('Issue type'),
      'insufficientQuantity',
    )
    await userEvent.type(within(pikachu).getByLabelText('Quantity required'), '3')
    await userEvent.type(within(pikachu).getByLabelText('Quantity found'), '1')
    await userEvent.type(within(pikachu).getByLabelText('Note (optional)'), 'Only one left')
    await userEvent.click(within(pikachu).getByRole('button', { name: 'Submit Issue' }))

    expect(ordersApi.reportIssue).toHaveBeenCalledWith(42, 1, {
      issueType: 'insufficientQuantity',
      requiredQuantity: 3,
      foundQuantity: 1,
      note: 'Only one left',
    })
    expect(await screen.findByRole('button', { name: 'Edit report' })).toBeInTheDocument()
    expect(within(pikachu).getByText(/Insufficient Quantity/)).toBeInTheDocument()
    expect(within(pikachu).getByText(/Only one left/)).toBeInTheDocument()
  })

  it('sends no quantities or note when the picker leaves them blank', async () => {
    const order = claimedOrder([line(1, 'Pikachu', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.reportIssue).mockResolvedValue(order)

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Report issue' }))
    await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
    await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))

    expect(ordersApi.reportIssue).toHaveBeenCalledWith(42, 1, {
      issueType: 'cardNotFound',
      requiredQuantity: null,
      foundQuantity: null,
      note: null,
    })
  })

  it('closes the issue form without reporting when cancelled', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder([line(1, 'Pikachu', null)]))

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Report issue' }))
    expect(screen.getByLabelText('Issue type')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByLabelText('Issue type')).not.toBeInTheDocument()
    expect(ordersApi.reportIssue).not.toHaveBeenCalled()
  })

  it('does not offer the Report Issue action to someone who does not hold the claim', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([line(1, 'Pikachu', null)]),
      claimedByEmployeeId: 99,
      claimedByEmployeeName: 'Someone Else',
    })

    renderPage()

    await screen.findByRole('article', { name: /Pikachu/i })
    expect(screen.queryByRole('button', { name: 'Report issue' })).not.toBeInTheDocument()
  })

  // 015-pick-completion T050 (PO decision 2026-09-19): releasing returns the picker to the order
  // list so they can pick up the next one without navigating back by hand.
  it('returns the picker to the order list after releasing', async () => {
    const order = claimedOrder([line(1, 'Pikachu', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.releaseOrder).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    })

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Release' }))

    expect(ordersApi.releaseOrder).toHaveBeenCalledWith(42)
    expect(await screen.findByText('Browse Orders list')).toBeInTheDocument()
  })

  it('stays on the order and shows an error when releasing fails', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder([line(1, 'Pikachu', null)]))
    vi.mocked(ordersApi.releaseOrder).mockRejectedValue(new Error('network'))

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Release' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.?t release/i)
    expect(screen.queryByText('Browse Orders list')).not.toBeInTheDocument()
  })

  it('keeps a manager on the order after a force-release', async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 2,
      displayName: 'Test Manager',
      role: 'ManagerAdmin',
    })
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder([line(1, 'Pikachu', null)]))
    vi.mocked(ordersApi.forceReleaseOrder).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    })

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Force-Release' }))

    expect(ordersApi.forceReleaseOrder).toHaveBeenCalledWith(42)
    expect(screen.queryByText('Browse Orders list')).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Order status: Ready')).toBeInTheDocument()
  })

  // 015-pick-completion T058 (branch review BR-003): the server no longer re-resolves card images
  // on a write, so the page must keep the ones it already loaded.
  it('keeps each line card image after recording a pick', async () => {
    const withImage = {
      ...line(1, 'Pikachu', null),
      imageUrl: 'https://example.com/pikachu.png',
    }
    const order = claimedOrder([withImage, line(2, 'Charizard', null)])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.recordPicked).mockResolvedValue({
      ...order,
      lines: [
        { ...withImage, pickOutcome: 'picked', imageUrl: null },
        { ...order.lines[1], imageUrl: null },
      ],
    })

    renderPage()

    const pikachu = await screen.findByRole('article', { name: /Pikachu/i })
    await userEvent.click(within(pikachu).getByRole('button', { name: 'Picked' }))

    expect(await screen.findByText(/1 of 2 cards pulled/)).toBeInTheDocument()
    expect(within(pikachu).getByRole('img', { name: /Pikachu/i })).toHaveAttribute(
      'src',
      'https://example.com/pikachu.png',
    )
  })

  it('keeps each line card image after reporting an issue', async () => {
    const withImage = {
      ...line(1, 'Pikachu', null),
      imageUrl: 'https://example.com/pikachu.png',
    }
    const order = claimedOrder([withImage])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.reportIssue).mockResolvedValue({
      ...order,
      status: 'needsAttention',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          ...withImage,
          pickOutcome: 'hasIssue',
          imageUrl: null,
          currentIssue: {
            issueType: 'cardNotFound',
            requiredQuantity: null,
            foundQuantity: null,
            note: null,
            reportedByEmployeeName: 'Test Picker',
            reportedAt: '2026-09-20T12:00:00Z',
          },
        },
      ],
    })

    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Report issue' }))
    await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
    await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))

    expect(await screen.findByRole('button', { name: 'Edit report' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Pikachu/i })).toHaveAttribute(
      'src',
      'https://example.com/pikachu.png',
    )
  })

  it('shows a distinct not-found state', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockRejectedValue(new ordersApi.OrderNotFoundError())

    renderPage(999)

    expect(await screen.findByRole('alert')).toHaveTextContent(/this order no longer exists/i)
    expect(screen.queryByText(/couldn.?t load order/i)).not.toBeInTheDocument()
  })

  it('uses the same neutral placeholder for every line and never renders a sourced image', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          productName: 'Genesect ex',
          productLine: 'Pokemon',
          set: 'SV: Black Bolt',
          collectorNumber: '#067/086',
          rarity: 'Double Rare',
          variant: 'Holofoil',
          condition: 'Near Mint',
          quantity: 1,
          imageUrl: null,
        },
        {
          productName: 'Pikachu',
          productLine: 'Pokemon',
          set: 'Base Set',
          collectorNumber: '#025/102',
          rarity: null,
          variant: null,
          condition: 'Lightly Played',
          quantity: 1,
          imageUrl: null,
        },
      ],
    })

    const { container } = renderPage()

    const lines = await screen.findAllByRole('article')
    expect(lines).toHaveLength(2)
    for (const line of lines) {
      const placeholder = within(line).getByLabelText('Card image unavailable')
      expect(placeholder).toHaveTextContent('No image')
    }
    expect(screen.getAllByLabelText('Card image unavailable')).toHaveLength(2)
    expect(container.querySelectorAll('img[src]')).toHaveLength(0)
  })

  it('renders a real image when imageUrl is present, and the placeholder when it is null', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [
        {
          productName: 'Genesect ex',
          productLine: 'Pokemon',
          set: 'SV: Black Bolt',
          collectorNumber: '#067/086',
          rarity: 'Double Rare',
          variant: 'Holofoil',
          condition: 'Near Mint',
          quantity: 1,
          imageUrl: 'https://example.com/genesect-ex.png',
        },
        {
          productName: 'Pikachu',
          productLine: 'Pokemon',
          set: 'Base Set',
          collectorNumber: '#025/102',
          rarity: null,
          variant: null,
          condition: 'Lightly Played',
          quantity: 1,
          imageUrl: null,
        },
      ],
    })

    renderPage()

    const genesect = await screen.findByRole('article', { name: /Genesect ex/i })
    const image = within(genesect).getByRole('img', { name: /Genesect ex/i })
    expect(image).toHaveAttribute('src', 'https://example.com/genesect-ex.png')
    expect(within(genesect).queryByLabelText('Card image unavailable')).not.toBeInTheDocument()

    const pikachu = screen.getByRole('article', { name: /Pikachu/i })
    expect(within(pikachu).getByLabelText('Card image unavailable')).toBeInTheDocument()
    expect(within(pikachu).queryByRole('img')).not.toBeInTheDocument()
  })

  // 016-mobile-picking T009 — set-aware picking in the list view (spec US1, PRD §13).
  describe('set grouping', () => {
    it('renders one header per set, ordered by game then set', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

      renderPage()

      const groups = await screen.findAllByRole('group')

      // Magic before Pokemon; within each, sets alphabetical.
      expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
        'Magic · Aetherdrift',
        'Magic · Bloomburrow',
        'Pokemon · Black Bolt',
        'Pokemon · Surging Sparks',
      ])
    })

    it('shows product and physical card counts per set', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

      renderPage()

      const blackBolt = await screen.findByRole('group', { name: 'Pokemon · Black Bolt' })

      // One product line, three physical cards — the distinction the picker needs at the box.
      expect(within(blackBolt).getByText(/1 product/i)).toBeInTheDocument()
      expect(within(blackBolt).getByText(/3 cards/i)).toBeInTheDocument()
    })

    it('keeps every line visible, including one with no recorded set', async () => {
      const lines = [
        buildLine({ productLine: 'Pokemon', set: 'Base Set', productName: 'Pikachu ex' }),
        buildLine({ productLine: 'Pokemon', set: '', productName: 'Mystery Promo' }),
      ]
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(lines))

      renderPage()

      // Never grouped out of existence (spec FR-005, Constitution V).
      expect(await screen.findByRole('article', { name: /Mystery Promo/i })).toBeInTheDocument()
      expect(screen.getAllByRole('article')).toHaveLength(2)
      expect(screen.getByRole('group', { name: /Set not recorded/i })).toBeInTheDocument()
    })
  })
})

// 016-mobile-picking: the page-level view switch. Nothing rendered the focused view through
// the page before, which is how a `view is not defined` reference survived a passing suite and
// a clean typecheck — the whole component threw the moment a phone-sized screen loaded it.
describe('OrderDetailPage on a phone', () => {
  let restore: (() => void) | null = null

  beforeEach(() => {
    // Without this, mock call counts accumulate across the tests in this block, and a
    // "was never called" assertion silently reads a previous test's calls.
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
    restore = installMatchMedia(390).restore
  })

  afterEach(() => {
    restore?.()
    restore = null
  })

  it('renders the card view, not the whole order', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

    renderPage()

    // One card, not five.
    expect(await screen.findByRole('article')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('offers a way out to the dashboard on every card', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

    renderPage()
    await screen.findByRole('article')

    // Before this replaced the view toggle, a picker was stuck on the order until the end.
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument()
  })

  it('offers no view toggle', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

    renderPage()

    await screen.findByRole('article')
    expect(screen.queryByRole('button', { name: /whole order/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /one card at a time/i })).not.toBeInTheDocument()
  })

  it('drops the order title block that pushed the record button below the fold', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(claimedOrder(buildMultiGameLines()))

    renderPage()

    await screen.findByRole('article')
    expect(screen.queryByRole('heading', { name: 'ORDER-DETAIL-42' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /browse orders/i })).not.toBeInTheDocument()
  })

  it('says which type of order is being picked', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder(buildMultiGameLines()),
      fulfillmentType: 'inStorePickup',
    })

    renderPage()

    await screen.findByRole('article')
    await userEvent.click(screen.getByRole('button', { name: 'Order details' }))
    expect(screen.getByText('In-store pickup')).toBeInTheDocument()
  })

  it('says when the customer ordered, and nothing when that is not known', async () => {
    const order = { ...claimedOrder(buildMultiGameLines()), claimedByEmployeeId: 2 }
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...order,
      orderedAt: '2026-10-05T14:30:00Z',
    })
    const { unmount } = renderPage()
    expect(await screen.findByText(/^Oct 5/, { selector: 'time' })).toBeInTheDocument()
    unmount()

    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({ ...order, orderedAt: null })
    renderPage()
    expect((await screen.findAllByRole('article')).length).toBeGreaterThan(1)
    expect(screen.queryByText(/Ordered/)).not.toBeInTheDocument()
  })

  // 023: one card at a time is for picking. Until the order is yours, a phone shows all of it.
  it('shows the whole order until it is claimed, then one card at a time', async () => {
    const lines = buildMultiGameLines()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder(lines),
      status: 'ready',
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    })
    vi.mocked(ordersApi.claimOrder).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Test Picker',
    })

    renderPage()

    expect(await screen.findByRole('heading', { name: 'ORDER-DETAIL-42' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(lines.length)

    await userEvent.click(screen.getByRole('button', { name: 'Claim' }))

    expect(await screen.findByRole('button', { name: /^(Skip|Next|Review)$/ })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('shows the whole order, and who is picking it, when someone else holds it', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([line(1, 'Pikachu', 'picked'), line(2, 'Charizard', null)]),
      claimedByEmployeeId: 2,
      claimedByEmployeeName: 'Sam',
    })

    renderPage()

    expect(await screen.findByText('Sam is picking this order.')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Order status/)).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('article', { name: /Pikachu/ })).getByText('Picked'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('article', { name: /Charizard/ })).getByText('Not picked'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /claim|picked|report issue/i })).toBeNull()
  })
})

// 016-mobile-picking T040-T042 (FR-023, FR-024, FR-027): claiming is an explicit act on the
// order, so viewing one is always safe. The endpoint has existed since feature 013; until now
// nothing surfaced it here, so opening an order from the dashboard was a dead end.
describe('OrderDetailPage — claiming', () => {
  beforeEach(() => {
    // Without this, mock call counts accumulate across the tests in this block, and a
    // "was never called" assertion silently reads a previous test's calls.
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  function unclaimedOrder(): ordersApi.OrderDetail {
    return {
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'ready',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [buildLine({ productName: 'Pikachu ex' })],
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    }
  }

  it('offers to claim an unclaimed order, and claims nothing by being opened', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(unclaimedOrder())

    renderPage()

    expect(await screen.findByRole('button', { name: /^claim/i })).toBeInTheDocument()
    // Viewing is safe (FR-023).
    expect(ordersApi.claimOrder).not.toHaveBeenCalled()
  })

  it('claims the order and makes picking available', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(unclaimedOrder())
    vi.mocked(ordersApi.claimOrder).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Test Picker',
    })

    renderPage()
    await user.click(await screen.findByRole('button', { name: /^claim/i }))

    expect(ordersApi.claimOrder).toHaveBeenCalledWith(42)
    expect(await screen.findByRole('button', { name: 'Picked' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^claim/i })).not.toBeInTheDocument()
  })

  it('names the holder when someone else claimed it first', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(unclaimedOrder())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new ordersApi.OrderAlreadyClaimedError('Sam'))

    renderPage()
    await user.click(await screen.findByRole('button', { name: /^claim/i }))

    // The server settles the race; this only reports what it said (FR-025).
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sam/)
  })

  it('explains rather than failing when the viewer already holds another order', async () => {
    const user = userEvent.setup()
    // Which order it is can't be looked up; the way to it is still offered (026).
    vi.mocked(dashboardApi.getDashboard).mockRejectedValue(new Error('down'))
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(unclaimedOrder())
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new ordersApi.EmployeeHasActiveClaimError(7))

    renderPage()
    await user.click(await screen.findByRole('button', { name: /^claim/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("You're already picking another order.")
    // And offers a way to the order they do hold, rather than a dead end (FR-027).
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/orders/7')
  })

  it('offers no claim action on an order someone else holds', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...unclaimedOrder(),
      status: 'inProgress',
      claimedByEmployeeId: 2,
      claimedByEmployeeName: 'Sam',
    })

    renderPage()

    await screen.findByRole('article')
    expect(screen.queryByRole('button', { name: /^claim/i })).not.toBeInTheDocument()
  })
})

// A picker on a phone had no way to let go of an order: Release lived only in the desktop
// navigation, and "Complete" on the review screen navigated away while still holding the claim.
// With one claim per employee enforced server-side, that left them unable to start anything else.
describe('OrderDetailPage on a phone — letting go of an order', () => {
  let restore: (() => void) | null = null

  beforeEach(() => {
    // Without this, mock call counts accumulate across the tests in this block, and a
    // "was never called" assertion silently reads a previous test's calls.
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(readyCounts(1, 1))
    restore = installMatchMedia(390).restore
  })

  afterEach(() => {
    restore?.()
    restore = null
  })

  it('offers Release while holding the order', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([buildLine({ productName: 'Only Card' })]),
    )

    renderPage()

    await screen.findByRole('article')
    await userEvent.click(screen.getByRole('button', { name: 'Order details' }))
    expect(screen.getByRole('button', { name: 'Release order' })).toBeInTheDocument()
  })

  it('offers no Release on an order it does not hold', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([buildLine({ productName: 'Only Card' })]),
      claimedByEmployeeId: 2,
      claimedByEmployeeName: 'Sam',
    })

    renderPage()

    await screen.findByRole('article')
    expect(
      screen.queryByRole('button', { name: /^(release|order details)/i }),
    ).not.toBeInTheDocument()
  })

  it('releases the claim when the picker completes the order', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([buildLine({ productName: 'Only Card', pickOutcome: 'picked' })]),
    )
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())

    renderPage()
    await screen.findByRole('article')

    // Past the last card is the review screen.
    await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    await user.click(await screen.findByRole('button', { name: /finish picking/i }))

    // Completing without releasing leaves the picker holding an order they have finished, and
    // unable to claim another.
    expect(ordersApi.finishOrder).toHaveBeenCalledWith(42)
    // Feature 017 changed where this lands. A finished pick used to drop the picker back on the
    // order list with nothing to show for it; now it ends on a screen that states the count and
    // prints the label (PRD §22). Releasing an order without finishing it still returns to the
    // list — that is the test above, and the two acts are deliberately separate.
    expect(await screen.findByText('Pick complete')).toBeInTheDocument()
    expect(screen.queryByText('Browse Orders list')).not.toBeInTheDocument()
  })

  // BR-001 (review round 2). "Next order" navigates to the same route, so React Router keeps this
  // page mounted and only the order id changes. The double-tap guard on Finish was left set after
  // the first order finished, and the second order's Finish did nothing at all.
  it('finishes the order that Next order opened, not only the first', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockImplementation(async (orderId: number) => ({
      ...claimedOrder([
        buildLine({ id: orderId * 10, productName: 'Only Card', pickOutcome: 'picked' }),
      ]),
      orderId,
      tcgplayerOrderId: `ORDER-DETAIL-${orderId}`,
    }))
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    vi.mocked(ordersApi.getOrderLabel).mockImplementation(async (orderId: number) =>
      buildLabel({ orderId, tcgplayerOrderId: `ORDER-DETAIL-${orderId}` }),
    )
    vi.mocked(ordersApi.pickNextOrder).mockResolvedValue({
      orderId: 43,
      tcgplayerOrderId: 'ORDER-DETAIL-43',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Test Picker',
    })

    renderPage()
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    await user.click(await screen.findByRole('button', { name: /finish picking/i }))
    await screen.findByText('Pick complete')

    await user.click(screen.getByRole('button', { name: 'Next shipping order' }))
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    await user.click(await screen.findByRole('button', { name: /finish picking/i }))

    expect(await screen.findByText('Pick complete')).toBeInTheDocument()
    expect(ordersApi.finishOrder).toHaveBeenLastCalledWith(43)
  })

  // BR-002 (review round 2). Moving between cards never waits for a write, so Finish can be tapped
  // while an issue report is still in flight. The label was requested at once and, under the
  // snapshot isolation production runs, read the order from before the report: "Pick complete"
  // and a ready-to-pack label for an order with an unresolved issue.
  it('waits for an in-flight issue report before finishing, and ends held', async () => {
    // On a phone the report's panel stays until it is saved, so only the list can do this (027).
    installMatchMedia(1280)
    const user = userEvent.setup()
    const order = claimedOrder([buildLine({ id: 7, productName: 'Only Card' })])
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    let reportCommitted = false
    let commitReport: () => void = () => {}
    vi.mocked(ordersApi.reportIssue).mockImplementation(
      () =>
        new Promise((resolve) => {
          commitReport = () => {
            reportCommitted = true
            resolve({ ...order, status: 'needsAttention' })
          }
        }),
    )
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    // Answers the way the server would: held only once the report has been committed.
    vi.mocked(ordersApi.getOrderLabel).mockImplementation(async () =>
      buildLabel({
        cardCount: 0,
        isHeld: reportCommitted,
        unresolvedProducts: reportCommitted
          ? [{ productName: 'Only Card', issueType: 'cardNotFound' }]
          : [],
      }),
    )

    renderPage()
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: /report issue/i }))
    await user.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
    await user.click(screen.getByRole('button', { name: /submit issue/i }))

    // The report is still in flight: finish anyway, as a quick hand does.
    await user.click(screen.getByRole('button', { name: /finish picking/i }))

    expect(ordersApi.getOrderLabel).not.toHaveBeenCalled()

    commitReport()

    expect(await screen.findByText(/needs a manager/i)).toBeInTheDocument()
    expect(screen.queryByText('Pick complete')).not.toBeInTheDocument()
  })

  it('says so when nothing has been picked yet', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([buildLine({ productName: 'Only Card' })]),
    )
    vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderNotStartedError())

    renderPage()
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    await user.click(await screen.findByRole('button', { name: /finish picking/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nothing has been picked on this order yet. To give it up, release it.',
    )
    expect(ordersApi.finishOrder).not.toHaveBeenCalled()
  })

  it('keeps the picker on the order when completing fails', async () => {
    const user = userEvent.setup()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([buildLine({ productName: 'Only Card', pickOutcome: 'picked' })]),
    )
    vi.mocked(ordersApi.finishOrder).mockRejectedValue(new Error('network'))

    renderPage()
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    await user.click(await screen.findByRole('button', { name: /finish picking/i }))

    // Navigating away on a failed release would report work as handed off when it was not.
    expect(screen.queryByText('Browse Orders list')).not.toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't/i)
  })
})

// FR-045. A packed sleeve has already left the building, so offering to claim it is offering
// something that cannot help. Note the boundary being drawn: a *picked* order stays claimable on
// purpose (feature 015 lets a picker re-claim one and revise its lines to fix a mis-pick).
// Packing is where that stops, which is why these two cases are tested against each other.
describe('OrderDetailPage on a computer — finishing', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(readyCounts(1, 1))
  })

  it('finishes from the whole order, and says what is left', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([
        buildLine({ id: 1, productName: 'Pulled Card', quantity: 3, pickOutcome: 'picked' }),
        buildLine({ id: 2, productName: 'Skipped Card', quantity: 2 }),
      ]),
    )
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())

    renderPage()
    expect(await screen.findByText(/3 of 5 cards pulled/)).toHaveTextContent(
      '3 of 5 cards pulled · 1 product not looked at',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Finish picking · 3 cards' }))

    expect(await screen.findByRole('heading', { name: 'Pick complete' })).toBeInTheDocument()
    expect(ordersApi.finishOrder).toHaveBeenCalledWith(42)
    // The order has been handed over: nothing here may offer to release or record it again.
    expect(screen.queryByRole('button', { name: /^release$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /home/i })).toHaveAttribute('href', '/')
  })

  const finishedOrder = async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([buildLine({ productName: 'First Card', pickOutcome: 'picked' })]),
    )
    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /finish picking/i }))
    await screen.findByRole('heading', { name: 'Pick complete' })
  }

  it('leaves the finish screen for the order this person already holds', async () => {
    await finishedOrder()
    vi.mocked(ordersApi.pickNextOrder).mockRejectedValue(
      new ordersApi.EmployeeHasActiveClaimError(43),
    )
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([buildLine({ productName: 'Held Card' })]),
      orderId: 43,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Next shipping order' }))
    await userEvent.click(await screen.findByRole('link', { name: 'another order' }))

    expect(await screen.findByRole('article', { name: /held card/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pick complete' })).not.toBeInTheDocument()
  })

  it('shows nothing of the last order when the next one does not load', async () => {
    await finishedOrder()
    vi.mocked(ordersApi.pickNextOrder).mockResolvedValue({
      orderId: 43,
      tcgplayerOrderId: 'ORDER-43',
      status: 'inProgress',
      claimedByEmployeeId: 1,
      claimedByEmployeeName: 'Test Picker',
    })
    vi.mocked(ordersApi.getOrderDetail).mockRejectedValue(new Error('down'))
    await userEvent.click(screen.getByRole('button', { name: 'Next shipping order' }))

    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
    expect(screen.queryByText('ORDER-DETAIL-42')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^release$/i })).not.toBeInTheDocument()
  })

  // The label is read first, then the claim is released: a pick recorded in between would be
  // saved, but the label and the finish screen would not know about it.
  it('records nothing more once Finish is pressed', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      claimedOrder([
        buildLine({ id: 1, productName: 'Pulled Card', pickOutcome: 'picked' }),
        buildLine({ id: 2, productName: 'Late Card' }),
      ]),
    )
    vi.mocked(ordersApi.getOrderLabel).mockReturnValue(new Promise(() => {}))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /finish picking/i }))
    expect(screen.getByRole('button', { name: 'Finishing…' })).toBeDisabled()

    const late = screen.getByRole('article', { name: /late card/i })
    fireEvent.click(within(late).getByRole('button', { name: /^picked$/i }))
    expect(ordersApi.recordPicked).not.toHaveBeenCalled()
  })

  it('offers no Finish on an order someone else holds', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      ...claimedOrder([buildLine({})]),
      claimedByEmployeeId: 2,
      claimedByEmployeeName: 'Sam',
    })
    renderPage()
    await screen.findByRole('article')
    expect(screen.queryByRole('button', { name: /finish picking/i })).not.toBeInTheDocument()
  })
})

describe('OrderDetailPage — a packed order is not claimable', () => {
  beforeEach(() => {
    installMatchMedia(false)
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  it('offers no Claim action for a packed order', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'packed',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [line(1, 'Pikachu', 'picked')],
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    })

    renderPage()
    await screen.findByRole('article')

    expect(screen.queryByRole('button', { name: /^claim$/i })).not.toBeInTheDocument()
  })

  it('still offers Claim for a picked order that has not been packed', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
      orderId: 42,
      tcgplayerOrderId: 'ORDER-DETAIL-42',
      status: 'picked',
      fulfillmentType: 'shipping',
      orderedAt: null,
      lines: [line(1, 'Pikachu', 'picked')],
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
    })

    renderPage()
    await screen.findByRole('article')

    expect(screen.getByRole('button', { name: /^claim$/i })).toBeInTheDocument()
  })
})

// 018 US4 (amended 2026-09-22). A reported row on the desktop kept Picked, which replaced the report
// with no hint that it would, and Report Issue opened a blank form, so changing a report meant
// entering it all again. A reported row now shows what was reported, with Resolved and Edit report.
describe('OrderDetailPage — a reported row (018 US4)', () => {
  const report: ordersApi.PickingIssueDetail = {
    issueType: 'cardNotFound',
    requiredQuantity: 4,
    foundQuantity: 3,
    note: 'Only 3 in the binder slot',
    reportedByEmployeeName: 'Sam',
    reportedAt: '2026-09-22T10:51:00Z',
  }
  const when = new Date(report.reportedAt).toLocaleString()

  function desktopOrder(
    currentIssue: ordersApi.PickingIssueDetail = report,
    claimedByEmployeeId = 1,
  ): ordersApi.OrderDetail {
    return {
      ...claimedOrder([
        buildIssueLine({ id: 1, productName: 'Charizard ex', quantity: 4, currentIssue }),
        buildLine({ id: 2, productName: 'Untouched Card' }),
        buildLine({ id: 3, productName: 'Pulled Card', pickOutcome: 'picked' }),
      ]),
      status: 'needsAttention',
      claimedByEmployeeId,
      claimedByEmployeeName: claimedByEmployeeId === 1 ? 'Test Picker' : 'Sam',
    }
  }

  const row = (name: string) => screen.getByRole('article', { name: `Product ${name}` })
  const reportedRow = async () => {
    await screen.findByRole('article', { name: 'Product Charizard ex' })
    return row('Charizard ex')
  }

  beforeEach(() => {
    vi.resetAllMocks()
    installMatchMedia(1280)
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  // T030
  it('shows what was reported, and offers Resolved and Edit report instead of Picked', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder())

    renderPage()
    const reported = await reportedRow()

    const panel = within(reported).getByRole('status')
    expect(within(panel).getByText('Card Not Found')).toBeInTheDocument()
    expect(within(panel).getByText('Required 4 · Found 3')).toBeInTheDocument()
    expect(within(panel).getByText('Only 3 in the binder slot')).toBeInTheDocument()
    expect(within(panel).getByText(`Sam · ${when}`)).toBeInTheDocument()
    expect(panel).not.toHaveTextContent(/pulled|short/i)
    expect(within(reported).getByRole('button', { name: 'Resolved' })).toBeInTheDocument()
    expect(within(reported).getByRole('button', { name: 'Edit report' })).toBeInTheDocument()
    expect(within(reported).queryByRole('button', { name: 'Picked' })).not.toBeInTheDocument()
    expect(within(reported).queryByRole('button', { name: 'Report issue' })).not.toBeInTheDocument()
  })

  it('shows a damaged-card report with no counts line', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      desktopOrder({
        ...report,
        issueType: 'damaged',
        requiredQuantity: null,
        foundQuantity: null,
        note: 'Corner crease, and it is the only copy',
      }),
    )

    renderPage()
    const panel = within(await reportedRow()).getByRole('status')

    expect(within(panel).getByText('Damaged')).toBeInTheDocument()
    expect(within(panel).getByText('Corner crease, and it is the only copy')).toBeInTheDocument()
    expect(panel).not.toHaveTextContent(/Required/)
  })

  it('records the product as picked when the report is resolved', async () => {
    const order = desktopOrder()
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
    vi.mocked(ordersApi.recordPicked).mockResolvedValue({
      ...order,
      lines: order.lines.map((l) =>
        l.id === 1 ? { ...l, pickOutcome: 'picked' as const, currentIssue: null } : l,
      ),
    })

    renderPage()
    await userEvent.click(within(await reportedRow()).getByRole('button', { name: 'Resolved' }))

    expect(ordersApi.recordPicked).toHaveBeenCalledWith(42, 1)
    expect(
      await within(row('Charizard ex')).findByRole('button', { name: 'Picked' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(row('Charizard ex')).queryByRole('status')).not.toBeInTheDocument()
  })

  it('cannot be tapped again while resolving, and keeps the report if it fails', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder())
    let fail: (reason: Error) => void = () => {}
    vi.mocked(ordersApi.recordPicked).mockImplementation(
      () => new Promise((_resolve, reject) => (fail = reject)),
    )

    renderPage()
    const reported = await reportedRow()
    await userEvent.click(within(reported).getByRole('button', { name: 'Resolved' }))

    expect(within(reported).getByRole('button', { name: 'Resolved' })).toBeDisabled()
    expect(within(reported).getByRole('button', { name: 'Edit report' })).toBeDisabled()

    fail(new Error('network'))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't record/i)
    expect(within(row('Charizard ex')).getByRole('status')).toHaveTextContent('Card Not Found')
  })

  it('edits the report in the row, starting from what was reported', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder())
    vi.mocked(ordersApi.reportIssue).mockResolvedValue(desktopOrder())

    renderPage()
    const reported = await reportedRow()
    await userEvent.click(within(reported).getByRole('button', { name: 'Edit report' }))

    expect(within(reported).getByLabelText('Issue type')).toHaveValue('cardNotFound')
    expect(within(reported).getByLabelText('Quantity required')).toHaveValue(4)
    expect(within(reported).getByLabelText('Quantity found')).toHaveValue(3)
    expect(within(reported).getByLabelText('Note (optional)')).toHaveValue(
      'Only 3 in the binder slot',
    )
    expect(within(reported).queryByRole('button', { name: 'Resolved' })).not.toBeInTheDocument()
    expect(within(reported).queryByRole('button', { name: 'Edit report' })).not.toBeInTheDocument()

    const note = within(reported).getByLabelText('Note (optional)')
    await userEvent.clear(note)
    await userEvent.type(note, 'Found one more in the back')
    await userEvent.click(within(reported).getByRole('button', { name: 'Submit Issue' }))

    expect(ordersApi.reportIssue).toHaveBeenCalledWith(42, 1, {
      issueType: 'cardNotFound',
      requiredQuantity: 4,
      foundQuantity: 3,
      note: 'Found one more in the back',
    })
  })

  it('changes nothing when editing is cancelled', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder())

    renderPage()
    const reported = await reportedRow()
    await userEvent.click(within(reported).getByRole('button', { name: 'Edit report' }))
    await userEvent.click(within(reported).getByRole('button', { name: 'Cancel' }))

    expect(ordersApi.reportIssue).not.toHaveBeenCalled()
    expect(within(reported).getByRole('button', { name: 'Edit report' })).toBeInTheDocument()
  })

  it('shows the report, with no way to change it, to someone who does not hold the order', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder(report, 2))

    renderPage()
    const reported = await reportedRow()

    expect(within(reported).getByRole('status')).toHaveTextContent('Card Not Found')
    expect(within(reported).queryByRole('button', { name: 'Resolved' })).not.toBeInTheDocument()
    expect(within(reported).queryByRole('button', { name: 'Edit report' })).not.toBeInTheDocument()
  })

  // T031 — what must not change.
  it('leaves rows without a report as they were', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(desktopOrder())

    renderPage()
    await reportedRow()

    for (const name of ['Untouched Card', 'Pulled Card']) {
      expect(within(row(name)).getByRole('button', { name: 'Picked' })).toBeInTheDocument()
      expect(within(row(name)).getByRole('button', { name: 'Report issue' })).toBeInTheDocument()
      expect(within(row(name)).queryByRole('status')).not.toBeInTheDocument()
    }
  })
})

describe('OrderDetailPage — API-imported lines', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    installMatchMedia(1280)
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Test Picker',
      role: 'Picker',
    })
  })

  function readyOrder(lines: ordersApi.OrderLineDetail[]): ordersApi.OrderDetail {
    return { ...claimedOrder(lines), status: 'ready', claimedByEmployeeId: null }
  }

  it('reads "No number" for a line with no collector number, never blank or null', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([buildLine({ productName: 'Sealed Box', collectorNumber: null })]),
    )

    renderPage()

    const sealed = await screen.findByRole('article', { name: /Sealed Box/i })
    expect(within(sealed).getByText('No number')).toBeInTheDocument()
    expect(within(sealed).queryByText('null')).not.toBeInTheDocument()
  })

  it('shows a language other than English beside the condition', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([
        buildLine({ productName: 'Japanese Card', condition: 'Near Mint', language: 'Japanese' }),
      ]),
    )

    renderPage()

    const card = await screen.findByRole('article', { name: /Japanese Card/i })
    expect(within(card).getByText('Near Mint · Japanese')).toBeInTheDocument()
  })

  it.each([['English'], [null]])('shows nothing extra for language %s', async (language) => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([buildLine({ productName: 'Plain Card', condition: 'Near Mint', language })]),
    )

    renderPage()

    const card = await screen.findByRole('article', { name: /Plain Card/i })
    expect(within(card).getByText('Near Mint')).toBeInTheDocument()
    expect(within(card).queryByText(/English/)).not.toBeInTheDocument()
  })

  it('asks TCGplayer for a sharp rendition of the line thumbnail', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([
        buildLine({
          productName: 'Api Card',
          imageUrl: 'https://tcgplayer-cdn.tcgplayer.com/product/900001_75w.jpg',
        }),
        buildLine({
          productName: 'Pdf Card',
          imageUrl: 'https://cards.scryfall.io/large/front/a/b/ab12.jpg',
        }),
      ]),
    )

    renderPage()

    const api = await screen.findByRole('article', { name: /Api Card/i })
    const apiImage = within(api).getByRole('img', { name: 'Api Card' })
    expect(apiImage).toHaveAttribute(
      'src',
      'https://tcgplayer-cdn.tcgplayer.com/product/900001_400w.jpg',
    )
    expect(apiImage).toHaveAttribute(
      'srcset',
      'https://tcgplayer-cdn.tcgplayer.com/product/900001_400w.jpg 400w, https://tcgplayer-cdn.tcgplayer.com/product/900001_in_1000x1000.jpg 1000w',
    )
    expect(apiImage).toHaveAttribute('sizes')

    const pdf = screen.getByRole('article', { name: /Pdf Card/i })
    const pdfImage = within(pdf).getByRole('img', { name: 'Pdf Card' })
    expect(pdfImage).toHaveAttribute('src', 'https://cards.scryfall.io/large/front/a/b/ab12.jpg')
    expect(pdfImage).not.toHaveAttribute('srcset')
  })

  it('falls back to the stored thumbnail, then to no image, when loading fails', async () => {
    const thumbnail = 'https://tcgplayer-cdn.tcgplayer.com/product/900001_75w.jpg'
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([buildLine({ productName: 'Api Card', imageUrl: thumbnail })]),
    )

    renderPage()

    const card = await screen.findByRole('article', { name: /Api Card/i })
    fireEvent.error(within(card).getByRole('img', { name: 'Api Card' }))
    expect(within(card).getByRole('img', { name: 'Api Card' })).toHaveAttribute('src', thumbnail)
    expect(within(card).getByRole('img', { name: 'Api Card' })).not.toHaveAttribute('srcset')

    fireEvent.error(within(card).getByRole('img', { name: 'Api Card' }))
    expect(within(card).queryByRole('img')).not.toBeInTheDocument()
    expect(within(card).getByLabelText('Card image unavailable')).toBeInTheDocument()
  })

  it('still emphasises a quantity above one', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
      readyOrder([
        buildLine({
          productName: 'Triple',
          quantity: 3,
          collectorNumber: null,
          language: 'Japanese',
        }),
      ]),
    )

    renderPage()

    const card = await screen.findByRole('article', { name: /Triple/i })
    expect(card.querySelector('[data-emphasis="high"]')).toHaveTextContent('3')
  })

  // 023: a computer deletes from the list, where several can be ticked.
  describe('deleting from the page', () => {
    let media: ReturnType<typeof installMatchMedia>
    beforeEach(() => {
      media = installMatchMedia(390)
      vi.mocked(authApi.me).mockResolvedValue({
        employeeId: 9,
        displayName: 'Robin',
        role: 'ManagerAdmin',
      })
      vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
        buildDeletionCheck({
          claimedCount: 1,
          pickers: [{ employeeId: 1, displayName: 'Test Picker' }],
        }),
      )
      vi.mocked(deletionApi.deleteOrders).mockResolvedValue({ deletedCount: 1, kept: [] })
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
        claimedOrder([line(1, 'Pikachu', null)]),
      )
    })
    afterEach(() => media.restore())

    it('lets a manager on a phone delete any order, then goes to the list', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Delete order' }))

      const dialog = await screen.findByRole('alertdialog')
      expect(dialog).toHaveTextContent('Delete order ORDER-DETAIL-42?')
      expect(dialog).toHaveTextContent('Test Picker is picking this order right now.')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete order' }))

      expect(deletionApi.deleteOrders).toHaveBeenCalledWith([42], buildDeletionCheck().asOf)
      expect(await screen.findByText('Browse Orders list')).toBeInTheDocument()
    })

    it('stays on the order and says so when the delete fails', async () => {
      vi.mocked(deletionApi.checkDeletion).mockRejectedValue(new Error('down'))
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Delete order' }))
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete. Try again.")
      expect(screen.getByRole('heading', { name: 'ORDER-DETAIL-42' })).toBeInTheDocument()
    })

    it('is not offered to a picker, or on a computer', async () => {
      media.setWidth(1280)
      const { unmount } = renderPage()
      await screen.findByRole('heading', { name: 'ORDER-DETAIL-42' })
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
      unmount()

      media.setWidth(390)
      vi.mocked(authApi.me).mockResolvedValue({
        employeeId: 2,
        displayName: 'Alex',
        role: 'Picker',
      })
      renderPage()
      await screen.findByRole('heading', { name: 'ORDER-DETAIL-42' })
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    })
  })

  // 021 FR-018 / US4 scenario 6: an order deleted while a picker has it open must say so, not
  // leave them acting on stale lines behind a generic error.
  describe('when the order is deleted mid-pick', () => {
    const NOT_FOUND = 'This order no longer exists. It may have been deleted.'
    const completeOrder = () =>
      claimedOrder([buildLine({ productName: 'Only Card', pickOutcome: 'picked' })])

    function LocationProbe() {
      return <p data-testid="location">{useLocation().pathname}</p>
    }

    function expectNotFoundState() {
      expect(screen.getByRole('alert')).toHaveTextContent(NOT_FOUND)
      expect(screen.queryByRole('article')).not.toBeInTheDocument()
      expect(screen.queryByText('Only Card')).not.toBeInTheDocument()
      expect(screen.queryByText('Pikachu')).not.toBeInTheDocument()
    }

    it('shows the not-found state when initial loading finds no order', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockRejectedValue(new ordersApi.OrderNotFoundError())

      renderPage(999)

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
    })

    it('shows it when recording a pick finds the order gone', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
        claimedOrder([line(1, 'Pikachu', null)]),
      )
      vi.mocked(ordersApi.recordPicked).mockRejectedValue(new ordersApi.OrderNotFoundError())

      renderPage()
      const card = await screen.findByRole('article', { name: /Pikachu/i })
      await userEvent.click(within(card).getByRole('button', { name: 'Picked' }))

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
      expectNotFoundState()
    })

    it('shows it when reporting an issue finds the order gone', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
        claimedOrder([line(1, 'Pikachu', null)]),
      )
      vi.mocked(ordersApi.reportIssue).mockRejectedValue(new ordersApi.OrderNotFoundError())

      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Report issue' }))
      await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
      await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
      expectNotFoundState()
    })

    it('shows it when releasing finds the order gone, without leaving the page', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
        claimedOrder([line(1, 'Pikachu', null)]),
      )
      vi.mocked(ordersApi.releaseOrder).mockRejectedValue(new ordersApi.OrderNotFoundError())

      render(
        <AuthProvider>
          <MemoryRouter initialEntries={['/orders/42']}>
            <Routes>
              <Route path="/orders/:orderId" element={<OrderDetailPage />} />
              <Route path="/orders" element={<p>Browse Orders list</p>} />
            </Routes>
            <LocationProbe />
          </MemoryRouter>
        </AuthProvider>,
      )
      await userEvent.click(await screen.findByRole('button', { name: 'Release' }))

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
      expectNotFoundState()
      // Navigation to the list would have changed the location; it is still the order's.
      expect(screen.getByTestId('location')).toHaveTextContent('/orders/42')
    })

    it('shows it when claiming finds the order gone', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue({
        ...claimedOrder([line(1, 'Pikachu', null)]),
        status: 'ready',
        claimedByEmployeeId: null,
        claimedByEmployeeName: null,
      })
      vi.mocked(ordersApi.claimOrder).mockRejectedValue(new ordersApi.OrderNotFoundError())

      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^claim/i }))

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
      expectNotFoundState()
    })

    it('shows it when force-releasing finds the order gone', async () => {
      vi.mocked(authApi.me).mockResolvedValue({
        employeeId: 2,
        displayName: 'Test Manager',
        role: 'ManagerAdmin',
      })
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
        claimedOrder([line(1, 'Pikachu', null)]),
      )
      vi.mocked(ordersApi.forceReleaseOrder).mockRejectedValue(new ordersApi.OrderNotFoundError())

      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Force-Release' }))

      expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
      expectNotFoundState()
    })

    // Finishing is the phone's review screen.
    describe('on a phone', () => {
      let restore: (() => void) | null = null
      beforeEach(() => {
        restore = installMatchMedia(390).restore
      })
      afterEach(() => {
        restore?.()
        restore = null
      })

      it('shows it when reprinting the label finds the order gone', async () => {
        vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(completeOrder())
        vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderNotFoundError())

        renderPage()
        await screen.findByRole('article')
        await userEvent.click(screen.getByRole('button', { name: 'Order details' }))
        await userEvent.click(screen.getByRole('button', { name: /print label/i }))

        expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
        expectNotFoundState()
      })

      async function openReviewAndFinish() {
        const user = userEvent.setup()
        renderPage()
        await screen.findByRole('article')
        await user.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
        await user.click(await screen.findByRole('button', { name: /finish picking/i }))
      }

      it('shows it when finishing cannot fetch the label because the order is gone', async () => {
        vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(completeOrder())
        vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderNotFoundError())

        await openReviewAndFinish()

        expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
        expectNotFoundState()
        expect(ordersApi.finishOrder).not.toHaveBeenCalled()
      })

      it('shows it when finishing finds the order gone at release', async () => {
        vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(completeOrder())
        vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
        vi.mocked(ordersApi.finishOrder).mockRejectedValue(new ordersApi.OrderNotFoundError())

        await openReviewAndFinish()

        expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
        expectNotFoundState()
        expect(screen.queryByText('Pick complete')).not.toBeInTheDocument()
      })
    })
  })
})
