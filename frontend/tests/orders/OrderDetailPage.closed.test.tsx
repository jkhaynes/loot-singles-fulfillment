import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { installMatchMedia } from '../support/matchMedia'
import { buildLabel } from '../support/labels'
import { buildLine, buildOrder, buildReleased } from '../support/orderBuilders'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
  releaseOrder: vi.fn(),
  finishOrder: vi.fn(),
  forceReleaseOrder: vi.fn(),
  getOrderLabel: vi.fn(),
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const CANCELLED = 'This order was cancelled on TCGplayer.'
const open = buildOrder({
  tcgplayerOrderId: 'SYN-1',
  lines: [
    buildLine({ productName: 'Pikachu', pickOutcome: 'picked' }),
    buildLine({ productName: 'Mew' }),
  ],
})
const cancelled = { ...open, closeReason: 'cancelled' as const }
const finished = { ...open, closeReason: 'finished' as const }

function OrdersList() {
  return <p>Orders list {JSON.stringify(useLocation().state)}</p>
}

function renderPage() {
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
}

/** Its page shows every product, records nothing, and offers one way on. */
async function expectClosedPage(message: string) {
  // Waits for this message: the label button shows its own until the order has been read again.
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))
  expect(screen.getByRole('article', { name: 'Product Pikachu' })).toHaveTextContent('Picked')
  expect(screen.getByRole('article', { name: 'Product Mew' })).toHaveTextContent('Not picked')
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Release order',
  ])
}

describe('OrderDetailPage: an order closed on TCGplayer while it is picked', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    installMatchMedia(1280)
    vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
  })

  describe.each([
    ['a computer', false],
    ['a phone', true],
  ])('on %s', (_name, isPhone) => {
    beforeEach(() => installMatchMedia(isPhone ? 390 : 1280))

    it('says a cancelled order was cancelled and what to do with the cards', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(cancelled)
      renderPage()
      await expectClosedPage(CANCELLED)
      expect(
        screen.getByText(
          'Stop picking and put back any cards you pulled. Then release it, and it leaves the list.',
        ),
      ).toBeInTheDocument()
    })

    it('says a finished order was marked by someone else', async () => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(finished)
      renderPage()
      await expectClosedPage('This order is already finished on TCGplayer.')
      expect(
        screen.getByText(
          'Someone marked it shipped or ready for pickup. Check with them before you pull anything else. Then release it, and it leaves the list.',
        ),
      ).toBeInTheDocument()
    })
  })

  it('opens the list, which says the order was taken off it, after the release', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(cancelled)
    vi.mocked(ordersApi.releaseOrder).mockResolvedValue(buildReleased('cancelled'))
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Release order' }))

    expect(await screen.findByText(/^Orders list/)).toHaveTextContent('"takenOff":"SYN-1"')
  })

  it('stays on the page and says so when the release fails', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(cancelled)
    vi.mocked(ordersApi.releaseOrder).mockRejectedValue(new Error('network'))
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Release order' }))

    expect(await screen.findByText(/couldn't release SYN-1/i)).toBeInTheDocument()
    expect(screen.getByText(CANCELLED)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Release order' })).toBeEnabled()
  })

  // The page was opened before the update.
  describe('when it was still open as the page loaded', () => {
    beforeEach(() => {
      vi.mocked(ordersApi.getOrderDetail).mockResolvedValueOnce(open).mockResolvedValue(cancelled)
    })

    const mew = async () => within(await screen.findByRole('article', { name: 'Product Mew' }))

    it('shows the message when a pick is refused', async () => {
      vi.mocked(ordersApi.recordPicked).mockRejectedValue(new ordersApi.OrderClosedError())
      renderPage()
      await userEvent.click((await mew()).getByRole('button', { name: 'Picked' }))
      await expectClosedPage(CANCELLED)
    })

    it('shows nothing of the order when it is gone by the time the page reads it again', async () => {
      vi.mocked(ordersApi.getOrderDetail)
        .mockReset()
        .mockResolvedValueOnce(open)
        .mockRejectedValue(new ordersApi.OrderNotFoundError())
      vi.mocked(ordersApi.recordPicked).mockRejectedValue(new ordersApi.OrderClosedError())
      renderPage()
      await userEvent.click((await mew()).getByRole('button', { name: 'Picked' }))
      expect(await screen.findByText(/This order no longer exists/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /release/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'SYN-1' })).not.toBeInTheDocument()
    })

    it('shows the message when a report is refused', async () => {
      vi.mocked(ordersApi.reportIssue).mockRejectedValue(new ordersApi.OrderClosedError())
      renderPage()
      await userEvent.click((await mew()).getByRole('button', { name: 'Report issue' }))
      await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'cardNotFound')
      await userEvent.click(screen.getByRole('button', { name: 'Submit Issue' }))
      await expectClosedPage(CANCELLED)
    })

    it('shows the message, and keeps the claim, when finishing is refused', async () => {
      vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderClosedError())
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^Finish picking/ }))
      await expectClosedPage(CANCELLED)
      expect(ordersApi.finishOrder).not.toHaveBeenCalled()
    })

    it('shows the message when a phone asks for its label', async () => {
      installMatchMedia(390)
      vi.mocked(ordersApi.getOrderLabel).mockRejectedValue(new ordersApi.OrderClosedError())
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Order details' }))
      await userEvent.click(screen.getByRole('button', { name: 'Print label' }))
      await expectClosedPage(CANCELLED)
    })

    // Closed in the moment between reading the label and giving up the claim.
    it('gives no finish screen when the release is what finds it closed', async () => {
      vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
      vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased('cancelled'))
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^Finish picking/ }))
      expect(await screen.findByText(/^Orders list/)).toHaveTextContent('"takenOff":"SYN-1"')
    })

    it('says it was taken off the list when it is simply released', async () => {
      vi.mocked(ordersApi.releaseOrder).mockResolvedValue(buildReleased('cancelled'))
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Release' }))
      expect(await screen.findByText(/^Orders list/)).toHaveTextContent('"takenOff":"SYN-1"')
    })
  })

  it('offers a manager who holds it on a phone only the release', async () => {
    installMatchMedia(390)
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Sam',
      role: 'ManagerAdmin',
    })
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(cancelled)
    renderPage()
    await expectClosedPage(CANCELLED)
  })

  it('opens the list when a manager force-releases it, since the order is gone', async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 2,
      displayName: 'Robin',
      role: 'ManagerAdmin',
    })
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(cancelled)
    vi.mocked(ordersApi.forceReleaseOrder).mockResolvedValue(buildReleased('cancelled'))
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Force-Release' }))

    expect(await screen.findByText(/^Orders list/)).toHaveTextContent('"takenOff":"SYN-1"')
  })
})
