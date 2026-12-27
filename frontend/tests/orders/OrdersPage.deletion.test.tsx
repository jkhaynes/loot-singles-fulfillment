import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrdersPage } from '../../src/features/orders/OrdersPage'
import * as deletionApi from '../../src/features/orders/deletionApi'
import * as ordersApi from '../../src/features/orders/ordersApi'
import type { OrderListItem } from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { buildDeletionCheck } from '../support/deletion'
import { installMatchMedia } from '../support/matchMedia'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrders: vi.fn(),
}))
vi.mock('../../src/features/orders/deletionApi', () => ({
  checkDeletion: vi.fn(),
  deleteOrders: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const asOf = buildDeletionCheck().asOf

function order(orderId: number, overrides: Partial<OrderListItem> = {}): OrderListItem {
  return {
    orderId,
    tcgplayerOrderId: `SYN-${orderId}`,
    customerName: null,
    status: 'ready',
    fulfillmentType: 'shipping',
    cardCount: 4,
    orderedAt: '2026-10-01T15:00:00Z',
    claimedByEmployeeId: null,
    claimedByEmployeeName: null,
    ...overrides,
  }
}

const pickup = order(3, { fulfillmentType: 'inStorePickup' })

function signInAs(role: string) {
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 9, displayName: 'Robin', role })
}

async function renderPage(state?: unknown, search = '') {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[{ pathname: '/orders', search, state }]}>
        <Link to="/orders">Orders in the top bar</Link>
        <Routes>
          <Route path="/orders" element={<OrdersPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findByRole('article', { name: 'Order SYN-1' })
}

const box = (id: number) => screen.findByRole('checkbox', { name: `Select SYN-${id}` })
const allBox = () => screen.findByRole('checkbox', { name: 'Select every order shown' })
const button = (name: string) => screen.getByRole('button', { name })
const dialog = () => screen.findByRole('alertdialog')

describe('OrdersPage: selecting and deleting', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    signInAs('ManagerAdmin')
    vi.mocked(ordersApi.getOrders).mockResolvedValue([order(1), order(2), pickup])
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(buildDeletionCheck())
    vi.mocked(deletionApi.deleteOrders).mockResolvedValue({ deletedCount: 1, kept: [] })
  })

  it('gives a picker nothing to select or delete with', async () => {
    signInAs('Picker')
    await renderPage()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })

  it('has no row menu and no "Delete orders…" any more', async () => {
    await renderPage()
    await box(1)
    expect(screen.queryByRole('button', { name: /actions|delete/i })).not.toBeInTheDocument()
  })

  it('swaps the status filter for a bar with the number ticked, Delete and Clear', async () => {
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(await box(3))

    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(button('Delete')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Status' })).not.toBeInTheDocument()

    await userEvent.click(button('Clear'))
    expect(await box(1)).not.toBeChecked()
    expect(screen.getByRole('group', { name: 'Status' })).toBeInTheDocument()
  })

  it('ticks every order shown, and no other', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('tab', { name: /shipping/i }))
    await userEvent.click(await allBox())

    expect(screen.getByText('2 selected')).toBeInTheDocument()
    expect(await box(1)).toBeChecked()
    expect(await box(2)).toBeChecked()

    await userEvent.click(await allBox())
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  })

  it('ticks the top box only when every order shown is ticked', async () => {
    await renderPage()
    for (const id of [1, 2]) await userEvent.click(await box(id))
    expect(await allBox()).not.toBeChecked()
    await userEvent.click(await box(3))
    expect(await allBox()).toBeChecked()
  })

  it('clears the ticks when the tab changes', async () => {
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(screen.getByRole('tab', { name: /pickup/i }))
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /all/i }))
    expect(await box(1)).not.toBeChecked()
  })

  it('clears the ticks when a link changes the tab', async () => {
    await renderPage(undefined, '?type=shipping')
    await userEvent.click(await box(1))
    await userEvent.click(screen.getByRole('link', { name: 'Orders in the top bar' }))
    expect(screen.getByRole('tab', { name: /all/i })).toHaveAttribute('aria-selected', 'true')
    expect(await box(1)).not.toBeChecked()
  })

  it.each([
    ['the tab changes', () => screen.getByRole('tab', { name: /pickup/i })],
    ['the ticks are cleared', () => button('Clear')],
  ])('drops the question when %s before it could be asked', async (_, control) => {
    let answer: (value: deletionApi.DeletionCheck) => void = () => {}
    vi.mocked(deletionApi.checkDeletion).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    )
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(button('Delete'))
    await userEvent.click(control())
    await act(async () => answer(buildDeletionCheck()))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('deletes one order after saying it may come back', async () => {
    await renderPage()
    await userEvent.click(await box(2))
    await userEvent.click(button('Delete'))

    expect(deletionApi.checkDeletion).toHaveBeenCalledWith([2])
    expect(within(await dialog()).getByRole('heading')).toHaveTextContent('Delete order SYN-2?')
    expect(await dialog()).toHaveTextContent(
      "This can't be undone. If it's still open on TCGplayer, it will come back on the next update, ready to pick.",
    )
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    vi.mocked(ordersApi.getOrders).mockResolvedValue([order(1), pickup])
    await userEvent.click(button('Delete order'))

    expect(deletionApi.deleteOrders).toHaveBeenCalledWith([2], asOf)
    expect(await screen.findByText('1 order deleted')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('SYN-2')).not.toBeInTheDocument())
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  })

  it.each([
    [
      { claimedCount: 1, pickers: [{ employeeId: 4, displayName: 'Sam' }] },
      'Sam is picking this order right now.',
    ],
    [
      { claimedCount: 1, pickers: [{ employeeId: 9, displayName: 'Robin' }] },
      'You are picking this order right now.',
    ],
    [{ withUnresolvedIssueCount: 1 }, 'This order has an unresolved picking issue.'],
    [{ startedCount: 1 }, 'Picking has started on this order.'],
    [{ finishedCount: 1 }, 'This order has already been picked.'],
  ])('says what deleting one order interrupts: %o', async (check, warning) => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(buildDeletionCheck(check))
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(button('Delete'))

    expect(await dialog()).toHaveTextContent(warning)
    expect(await dialog()).toHaveTextContent('ready to pick again.')
    // Typing DELETE is for several orders at once.
    expect(button('Delete order')).toBeEnabled()
  })

  it('says how many of each type, and what several orders interrupt, and asks for DELETE', async () => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
      buildDeletionCheck({
        orderCounts: { inStorePickup: 1, shipping: 5 },
        claimedCount: 2,
        pickers: [
          { employeeId: 9, displayName: 'Robin' },
          { employeeId: 4, displayName: 'Sam' },
        ],
        withUnresolvedIssueCount: 1,
        startedCount: 1,
        finishedCount: 2,
      }),
    )
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(await box(3))
    await userEvent.click(button('Delete'))

    const shown = await dialog()
    // The server's count: the list on this page may be old.
    expect(within(shown).getByRole('heading')).toHaveTextContent('Delete 6 orders?')
    expect(shown).toHaveTextContent('1 pickup and 5 shipping orders.')
    expect(shown).toHaveTextContent('2 orders are being picked right now by you, Sam.')
    expect(shown).toHaveTextContent('1 order has an unresolved picking issue.')
    expect(shown).toHaveTextContent('1 order has picking already started.')
    expect(shown).toHaveTextContent('2 orders have already been picked or packed.')
    expect(shown).toHaveTextContent('Any still open on TCGplayer will come back')

    expect(button('Delete orders')).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.click(button('Delete orders'))
    expect(deletionApi.deleteOrders).toHaveBeenCalledWith([1, 3], asOf)
  })

  it('asks for DELETE when every order goes, even if none was started', async () => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
      buildDeletionCheck({ orderCounts: { inStorePickup: 1, shipping: 2 }, isEveryOrder: true }),
    )
    await renderPage()
    await userEvent.click(await allBox())
    await userEvent.click(button('Delete'))

    expect(within(await dialog()).getByRole('heading')).toHaveTextContent('Delete all 3 orders?')
    expect(button('Delete orders')).toBeDisabled()
  })

  it('does not ask for DELETE for several untouched orders', async () => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
      buildDeletionCheck({ orderCounts: { inStorePickup: 0, shipping: 2 } }),
    )
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(await box(2))
    await userEvent.click(button('Delete'))

    expect(await dialog()).toHaveTextContent('2 shipping orders.')
    expect(button('Delete orders')).toBeEnabled()
  })

  it('keeps the orders and the ticks when told to', async () => {
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(button('Delete'))
    await dialog()
    await userEvent.click(button('Keep order'))

    expect(deletionApi.deleteOrders).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await box(1)).toBeChecked()
  })

  // 026
  it('names the customer of the one order being deleted', async () => {
    vi.mocked(ordersApi.getOrders).mockResolvedValue([
      order(1),
      order(2, { customerName: 'Priya Ramanathan' }),
    ])
    await renderPage()
    await userEvent.click(await screen.findByRole('checkbox', { name: /SYN-2/ }))
    await userEvent.click(button('Delete'))

    expect(within(await dialog()).getByRole('heading')).toHaveTextContent(
      'Delete order Priya Ramanathan (SYN-2)?',
    )
  })

  it('names an order someone started meanwhile, and who', async () => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
      buildDeletionCheck({ orderCounts: { inStorePickup: 0, shipping: 2 } }),
    )
    vi.mocked(deletionApi.deleteOrders).mockResolvedValue({
      deletedCount: 1,
      kept: [
        {
          orderId: 1,
          tcgplayerOrderId: 'SYN-1',
          customerName: 'Priya Ramanathan',
          claimedByEmployeeName: 'Sam',
        },
      ],
    })
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(await box(2))
    await userEvent.click(button('Delete'))
    await dialog()
    await userEvent.click(button('Delete orders'))

    expect(await screen.findByText('Priya Ramanathan (SYN-1) was kept.')).toBeInTheDocument()
    expect(screen.getByText('Sam started picking it after you pressed Delete.')).toBeInTheDocument()
    expect(screen.getByText('1 order deleted')).toBeInTheDocument()
  })

  it('names every order that was kept', async () => {
    const kept = [1, 2].map((orderId) => ({
      orderId,
      tcgplayerOrderId: `SYN-${orderId}`,
      customerName: orderId === 1 ? 'Priya Ramanathan' : null,
      claimedByEmployeeName: orderId === 1 ? 'Sam' : 'Alex',
    }))
    await renderPage({ deletion: { deletedCount: 0, kept } })

    expect(screen.getByText('2 orders were kept.')).toBeInTheDocument()
    expect(
      screen.getByText('Sam started picking Priya Ramanathan (SYN-1) after you pressed Delete.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Alex started picking SYN-2 after you pressed Delete.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/deleted/)).not.toBeInTheDocument()
  })

  it('says a closed order was taken off the list after it was released on its own page', async () => {
    await renderPage({ takenOff: 'SYN-9' })

    expect(screen.getByRole('status')).toHaveTextContent('SYN-9 released and taken off the list')
  })

  it('counts an order someone else already deleted as done', async () => {
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(
      buildDeletionCheck({ orderCounts: { inStorePickup: 0, shipping: 0 } }),
    )
    await renderPage()
    await userEvent.click(await box(2))
    vi.mocked(ordersApi.getOrders).mockResolvedValue([order(1), pickup])
    await userEvent.click(button('Delete'))

    expect(await screen.findByText('1 order deleted')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('SYN-2')).not.toBeInTheDocument())
  })

  it('sends one request when Delete is pressed twice, and says it is working', async () => {
    let finish: (value: deletionApi.OrderDeletion) => void = () => {}
    vi.mocked(deletionApi.deleteOrders).mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    )
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(button('Delete'))
    await dialog()
    await userEvent.dblClick(button('Delete order'))

    expect(button('Deleting…')).toBeDisabled()
    expect(deletionApi.deleteOrders).toHaveBeenCalledTimes(1)
    finish({ deletedCount: 1, kept: [] })
    expect(await screen.findByText('1 order deleted')).toBeInTheDocument()
  })

  it('says so, and keeps the ticks, when the check or the delete fails', async () => {
    vi.mocked(deletionApi.checkDeletion).mockRejectedValueOnce(new Error('down'))
    vi.mocked(deletionApi.deleteOrders).mockRejectedValue(new Error('down'))
    await renderPage()
    await userEvent.click(await box(1))
    await userEvent.click(button('Delete'))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete. Try again.")

    await userEvent.click(button('Delete'))
    await dialog()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(button('Delete order'))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete. Try again.")
    expect(await box(1)).toBeChecked()
  })

  describe('on a phone', () => {
    let media: ReturnType<typeof installMatchMedia>
    beforeEach(() => (media = installMatchMedia(390)))
    afterEach(() => media.restore())

    it('has no ticks: orders are deleted from their own page', async () => {
      await renderPage()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    })

    it("says what happened on the order's page it came from", async () => {
      await renderPage({ deletion: { deletedCount: 1, kept: [] } })
      expect(screen.getByText('1 order deleted')).toBeInTheDocument()
    })
  })
})
