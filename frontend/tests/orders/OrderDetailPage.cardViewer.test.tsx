import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { buildLine, buildOrder, buildUnclaimedOrder } from '../support/orderBuilders'
import { installMatchMedia } from '../support/matchMedia'
import type { MatchMediaController } from '../support/matchMedia'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  claimOrder: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

const scryfall = (name: string) => `https://cards.scryfall.io/large/${name}.jpg`

const lines = () => [
  buildLine({ id: 1, set: 'Alpha', productName: 'First Card', imageUrl: scryfall('first') }),
  buildLine({ id: 2, set: 'Alpha', productName: 'Second Card', imageUrl: scryfall('second') }),
  buildLine({ id: 3, set: 'Alpha', productName: 'Plain Card', imageUrl: null }),
]

/** Stands in for the browser: its Back button, and which page it is on. */
function Browser() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
      <p>At {pathname}</p>
    </>
  )
}

/** `state` is what a refresh finds in the history, on top of the order's own entry. */
function renderPage(state?: unknown) {
  const refreshed = state === undefined ? [] : [{ pathname: '/orders/1', state }]
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders', '/orders/1', ...refreshed]}>
        <Browser />
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/orders" element={<p>Orders list</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

const opener = (name: string) => screen.findByRole('button', { name: `See ${name} larger` })
const viewer = () => screen.queryByRole('dialog')
/** After a tap closes the viewer, the page ignores taps for a moment. */
const tapsWorkAgain = () => act(() => new Promise((resolve) => setTimeout(resolve, 450)))
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Browser back' }))

describe('OrderDetailPage — a card image, larger', () => {
  let media: MatchMediaController

  beforeEach(() => {
    vi.resetAllMocks()
    media = installMatchMedia(1280)
    vi.mocked(authApi.me).mockResolvedValue({
      employeeId: 1,
      displayName: 'Sam',
      role: 'Picker',
    })
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildOrder({ lines: lines() }))
  })
  afterEach(async () => {
    await tapsWorkAgain()
    media.restore()
  })

  it('opens the card that was clicked, from the whole order', async () => {
    renderPage()

    await userEvent.click(await opener('Second Card'))

    const image = within(viewer()!).getByRole('img', { name: 'Second Card' })
    expect(image).toHaveAttribute('src', scryfall('second'))
  })

  it('opens on an order nobody holds', async () => {
    vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildUnclaimedOrder({ lines: lines() }))
    renderPage()

    await userEvent.click(await opener('First Card'))

    expect(viewer()).toBeInTheDocument()
  })

  it('shows the image only', async () => {
    renderPage()
    await userEvent.click(await opener('First Card'))

    expect(viewer()).toHaveTextContent(/^Tap anywhere to close$/)
    expect(within(viewer()!).queryByRole('button')).not.toBeInTheDocument()
  })

  it('marks the image on the picking screen, and leaves the list plain', async () => {
    renderPage()
    expect((await opener('First Card')).querySelector('svg')).toBeNull()

    act(() => media.setWidth(390))
    expect((await opener('First Card')).querySelector('svg')).toBeInTheDocument()
  })

  it('offers nothing to tap where there is no image', async () => {
    renderPage()
    await opener('First Card')

    expect(screen.queryByRole('button', { name: /See Plain Card/ })).not.toBeInTheDocument()
  })

  it.each([
    ['a tap', () => fireEvent.click(within(viewer()!).getByRole('img'))],
    ['Esc', () => fireEvent(viewer()!, new Event('cancel', { cancelable: true }))],
    ['the back button', back],
  ])('closes on %s, leaving no extra step in the history', async (_, close) => {
    renderPage()
    await userEvent.click(await opener('First Card'))

    close()

    await waitFor(() => expect(viewer()).not.toBeInTheDocument())
    expect(screen.getByText('At /orders/1')).toBeInTheDocument()
    await tapsWorkAgain()
    back()
    expect(await screen.findByText('Orders list')).toBeInTheDocument()
  })

  it('records nothing and does not reload the order', async () => {
    renderPage()
    await userEvent.click(await opener('First Card'))
    fireEvent.click(viewer()!)
    await waitFor(() => expect(viewer()).not.toBeInTheDocument())

    expect(ordersApi.recordPicked).not.toHaveBeenCalled()
    expect(ordersApi.reportIssue).not.toHaveBeenCalled()
    expect(ordersApi.getOrderDetail).toHaveBeenCalledTimes(1)
  })

  it('ignores the second half of a double tap, then works again', async () => {
    renderPage()
    await userEvent.click(await opener('First Card'))
    const picked = () => screen.getAllByRole('button', { name: 'Picked' })[0]

    fireEvent.click(viewer()!)
    fireEvent.click(picked())
    expect(ordersApi.recordPicked).not.toHaveBeenCalled()

    vi.mocked(ordersApi.recordPicked).mockReturnValue(new Promise(() => {}))
    await tapsWorkAgain()
    fireEvent.click(picked())
    expect(ordersApi.recordPicked).toHaveBeenCalledTimes(1)
  })

  it('shows the card again after a refresh', async () => {
    renderPage({ openCard: { lineId: 2, shownSrc: scryfall('second') } })

    expect(await screen.findByRole('dialog', { name: 'Second Card' })).toBeInTheDocument()
  })

  it.each([
    ['is not in the order', 99],
    ['has no image', 3],
  ])('opens nothing for a line that %s', async (_, lineId) => {
    renderPage({ openCard: { lineId, shownSrc: scryfall('gone') } })
    await opener('First Card')

    expect(viewer()).not.toBeInTheDocument()
  })

  describe('while picking on a phone', () => {
    beforeEach(() => media.setWidth(390))

    it('opens the current card, and comes back to it', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^(Skip|Next|Review)$/ }))

      await userEvent.click(await opener('Second Card'))
      expect(viewer()).toHaveAccessibleName('Second Card')

      fireEvent.click(viewer()!)
      await waitFor(() => expect(viewer()).not.toBeInTheDocument())
      expect(screen.getByRole('heading', { name: 'Second Card' })).toBeInTheDocument()
    })

    it('comes back to the same card when the image is closed while the phone is turned', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^(Skip|Next|Review)$/ }))
      await userEvent.click(await opener('Second Card'))
      act(() => media.setWidth(844))

      fireEvent.click(viewer()!)
      await waitFor(() => expect(viewer()).not.toBeInTheDocument())
      act(() => media.setWidth(390))

      expect(screen.getByRole('heading', { name: 'Second Card' })).toBeInTheDocument()
    })

    it('picks up at a card opened from the list while the phone was turned', async () => {
      media.setWidth(844)
      renderPage()
      await userEvent.click(await opener('Second Card'))
      fireEvent.click(viewer()!)
      await waitFor(() => expect(viewer()).not.toBeInTheDocument())

      act(() => media.setWidth(390))

      expect(screen.getByRole('heading', { name: 'Second Card' })).toBeInTheDocument()
    })

    describe('on an order nobody holds yet', () => {
      beforeEach(() => {
        vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
          buildUnclaimedOrder({ lines: lines() }),
        )
        vi.mocked(ordersApi.claimOrder).mockResolvedValue({
          orderId: 1,
          tcgplayerOrderId: 'TCG-1',
          status: 'inProgress',
          claimedByEmployeeId: 1,
          claimedByEmployeeName: 'Sam',
          closeReason: null,
        })
      })

      async function closeAndClaim() {
        fireEvent.click(viewer()!)
        await waitFor(() => expect(viewer()).not.toBeInTheDocument())
        await tapsWorkAgain()
        await userEvent.click(screen.getByRole('button', { name: 'Claim' }))
        await screen.findByRole('button', { name: /^(Skip|Next|Review)$/ })
      }

      it('starts picking at the first card, whichever was looked at before claiming', async () => {
        renderPage()
        await userEvent.click(await opener('Second Card'))

        await closeAndClaim()

        expect(screen.getByRole('heading', { name: 'First Card' })).toBeInTheDocument()
      })

      it('starts picking at the first card after a refresh with another one open', async () => {
        renderPage({ openCard: { lineId: 2, shownSrc: scryfall('second') } })
        await screen.findByRole('dialog', { name: 'Second Card' })

        await closeAndClaim()

        expect(screen.getByRole('heading', { name: 'First Card' })).toBeInTheDocument()
      })
    })

    it('stays open while the phone is turned, and on the same card when turned back', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: /^(Skip|Next|Review)$/ }))
      await userEvent.click(await opener('Second Card'))

      act(() => media.setWidth(844))
      expect(viewer()).toHaveAccessibleName('Second Card')
      act(() => media.setWidth(390))
      expect(viewer()).toHaveAccessibleName('Second Card')

      fireEvent.click(viewer()!)
      await waitFor(() => expect(viewer()).not.toBeInTheDocument())
      expect(screen.getByRole('heading', { name: 'Second Card' })).toBeInTheDocument()
    })
  })
})
