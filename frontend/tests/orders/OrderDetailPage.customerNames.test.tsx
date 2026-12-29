import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import * as dashboardApi from '../../src/features/dashboard/dashboardApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as deletionApi from '../../src/features/orders/deletionApi'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { buildDashboard, buildHeldOrder, readyCounts } from '../support/dashboard'
import { buildDeletionCheck } from '../support/deletion'
import { buildLabel } from '../support/labels'
import { installMatchMedia } from '../support/matchMedia'
import { buildLine, buildOrder, buildReleased, buildUnclaimedOrder } from '../support/orderBuilders'

// 026: whose order it is, while picking it and when it is done.

vi.mock('../../src/features/dashboard/dashboardApi', () => ({ getDashboard: vi.fn() }))
vi.mock('../../src/features/orders/deletionApi', () => ({
  checkDeletion: vi.fn(),
  deleteOrders: vi.fn(),
}))
vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  releaseOrder: vi.fn(),
  claimOrder: vi.fn(),
  forceReleaseOrder: vi.fn(),
  finishOrder: vi.fn(),
  getOrderLabel: vi.fn(),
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

const NAME = 'Priya Ramanathan'
const NUMBER = 'SYN-0001-A1B2C'
const PHONE = 390
const COMPUTER = 1280

const lines = [buildLine({ productName: 'Pikachu', pickOutcome: 'picked' })]
const named = { tcgplayerOrderId: NUMBER, customerName: NAME, lines }
const unnamed = { ...named, customerName: null }

function OrdersList() {
  return <p>Orders list {JSON.stringify(useLocation().state)}</p>
}

async function renderPage(order: ordersApi.OrderDetail, width: number) {
  installMatchMedia(width)
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(order)
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/orders" element={<OrdersList />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findByRole('article')
}

describe('OrderDetailPage: whose order it is', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(readyCounts(1, 1))
  })

  it.each([
    ['held by me, on a computer', buildOrder(named), COMPUTER],
    [
      'held by someone else, on a computer',
      buildOrder({ ...named, claimedByEmployeeId: 2 }),
      COMPUTER,
    ],
    ['held by nobody, on a computer', buildUnclaimedOrder(named), COMPUTER],
    ['held by nobody, on a phone', buildUnclaimedOrder(named), PHONE],
  ])('is headed by the name, with the number under it: %s', async (_, order, width) => {
    await renderPage(order, width)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(NAME)
    expect(screen.getByText(NUMBER)).toBeInTheDocument()
  })

  it('is headed by the number, once, without a name', async () => {
    await renderPage(buildOrder(unnamed), COMPUTER)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(NUMBER)
    expect(screen.getAllByText(NUMBER)).toHaveLength(1)
  })

  it('says the name and the number on every card and on the final review, on a phone', async () => {
    await renderPage(buildOrder(named), PHONE)
    expect(screen.getByText(NAME)).toBeInTheDocument()
    expect(screen.getByText(NUMBER)).toBeInTheDocument()
    // The short code this replaces.
    expect(screen.queryByText('A1B2C')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^(Skip|Next|Review)$/ }))
    expect(await screen.findByText(/count the sleeve/i)).toBeInTheDocument()
    expect(screen.getByText(NAME)).toBeInTheDocument()
    expect(screen.getByText(NUMBER)).toBeInTheDocument()
  })

  it('says the number once on a card without a name, on a phone', async () => {
    await renderPage(buildOrder(unnamed), PHONE)

    expect(screen.getAllByText(NUMBER)).toHaveLength(1)
  })

  describe.each([
    ['finished', false, 'Pick complete'],
    ['held', true, 'Pick ended: needs a manager'],
  ])('when the pick is %s', (_, isHeld, title) => {
    async function finish(order: ordersApi.OrderDetail) {
      vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
      vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(
        buildLabel({ orderId: 1, tcgplayerOrderId: NUMBER, isHeld }),
      )
      await renderPage(order, COMPUTER)
      await userEvent.click(screen.getByRole('button', { name: /^finish picking/i }))
      return (await screen.findByRole('heading', { name: title })).parentElement!
    }

    it('says the name above the number, and keeps it off the label', async () => {
      const summary = await finish(buildOrder(named))

      const name = within(summary).getByText(NAME)
      const number = within(summary).getByText(NUMBER)
      expect(name.compareDocumentPosition(number)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      // Neither the preview nor what is printed says it.
      expect(screen.getAllByText(NAME)).toHaveLength(1)
      expect(screen.getByLabelText(/^(order|hold) label$/i)).not.toHaveTextContent(NAME)
    })

    it('says the number once without a name', async () => {
      const summary = await finish(buildOrder(unnamed))

      expect(within(summary).getAllByText(NUMBER)).toHaveLength(1)
    })
  })

  it('names a closed order that a release took off the list', async () => {
    vi.mocked(ordersApi.releaseOrder).mockResolvedValue(buildReleased('cancelled'))
    await renderPage({ ...buildOrder(named), closeReason: 'cancelled' }, COMPUTER)
    await userEvent.click(screen.getByRole('button', { name: 'Release order' }))

    expect(await screen.findByText(/^Orders list/)).toHaveTextContent(
      `"takenOff":"${NAME} (${NUMBER})"`,
    )
  })

  it.each([
    [
      'taken',
      new ordersApi.OrderAlreadyClaimedError('Alex'),
      `Alex claimed ${NAME} (${NUMBER}) first.`,
    ],
    ['down', new Error('down'), `Couldn't claim ${NAME} (${NUMBER}).`],
  ])('names the order that could not be claimed: %s', async (_, error, message) => {
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(error)
    await renderPage(buildUnclaimedOrder(named), COMPUTER)
    await userEvent.click(screen.getByRole('button', { name: /^claim/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('names the order you already hold when another is claimed', async () => {
    vi.mocked(ordersApi.claimOrder).mockRejectedValue(new ordersApi.EmployeeHasActiveClaimError(7))
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(
      buildDashboard({
        activeClaim: buildHeldOrder({
          orderId: 7,
          tcgplayerOrderId: 'HELD',
          customerName: 'Yuki Tanabe',
        }),
      }),
    )
    await renderPage(buildUnclaimedOrder(named), COMPUTER)
    await userEvent.click(screen.getByRole('button', { name: /^claim/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("You're already picking Yuki Tanabe (HELD).")
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/orders/7')
  })

  it('names the order that could not be released', async () => {
    vi.mocked(ordersApi.releaseOrder).mockRejectedValue(new Error('down'))
    await renderPage(buildOrder(named), COMPUTER)
    await userEvent.click(screen.getByRole('button', { name: 'Release' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Couldn't release ${NAME} (${NUMBER}).`,
    )
  })

  it('names the order being deleted', async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 9,
      displayName: 'Robin',
      role: 'ManagerAdmin',
    })
    vi.mocked(deletionApi.checkDeletion).mockResolvedValue(buildDeletionCheck())
    await renderPage(buildUnclaimedOrder(named), PHONE)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete order' }))

    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      `Delete order ${NAME} (${NUMBER})?`,
    )
  })
})
