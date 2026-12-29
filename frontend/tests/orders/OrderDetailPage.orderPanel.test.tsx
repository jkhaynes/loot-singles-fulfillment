import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { buildLabel } from '../support/labels'
import { installMatchMedia } from '../support/matchMedia'
import type { OrderOptions } from '../support/orderBuilders'
import { buildIssueLine, buildLine, buildOrder, buildReleased } from '../support/orderBuilders'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
  recordPicked: vi.fn(),
  releaseOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

vi.mock('jsbarcode', () => ({ default: vi.fn() }))
vi.mock('qrcode-generator', () => ({
  default: () => ({ addData: vi.fn(), make: vi.fn(), createSvgTag: () => '<svg />' }),
}))

const NUMBER = 'F8433182-7B9B3B-BC75E'
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const next = () => button(/^(Skip|Next|Review)$/)
const topLine = () => screen.getByRole('banner')
const segments = () => within(topLine()).queryAllByRole('listitem')
const panel = (name = 'Priya Ramanathan') => screen.getByRole('dialog', { name })
const openPanel = () => userEvent.click(button('Order details'))

async function openOrder(options: OrderOptions = {}) {
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(
    buildOrder({ customerName: 'Priya Ramanathan', ...options }),
  )
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/orders" element={<p>Orders list</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findByRole('article')
}

const mixed = () => [
  buildLine({ id: 1, set: 'Alpha', quantity: 4, pickOutcome: 'picked' }),
  buildIssueLine({ id: 2, set: 'Alpha', quantity: 2 }),
  buildLine({ id: 3, set: 'Beta', quantity: 3 }),
]

beforeEach(() => {
  vi.resetAllMocks()
  installMatchMedia(390)
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
})

// 027: one slim line says whose order it is and how much of it is pulled.
describe('OrderDetailPage on a phone: the top line', () => {
  it('names the customer and counts every copy pulled, but no reported card', async () => {
    await openOrder({ lines: mixed() })

    expect(topLine()).toHaveTextContent('Priya Ramanathan')
    expect(topLine()).toHaveTextContent('4 of 9 cards pulled')
    expect(screen.queryByText(NUMBER)).not.toBeInTheDocument()
    expect(screen.queryByText(/product \d+ of/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  })

  it('shows the order number when there is no name', async () => {
    await openOrder({ customerName: null })
    expect(topLine()).toHaveTextContent(NUMBER)
  })

  it('has a segment for each different card, showing its outcome and which is current', async () => {
    await openOrder({ lines: mixed() })
    await userEvent.click(next())

    expect(segments().map((each) => each.dataset.outcome)).toEqual([
      'picked',
      'hasIssue',
      undefined,
    ])
    expect(segments().map((each) => each.getAttribute('aria-current'))).toEqual([
      null,
      'true',
      null,
    ])
  })

  it.each([
    [12, 12],
    [13, 0],
  ])('for %i different cards shows %i segments', async (count, shown) => {
    const lines = Array.from({ length: count }, (_, index) =>
      buildLine({ id: index + 1, pickOutcome: index === 0 ? 'picked' : null }),
    )
    await openOrder({ lines })

    expect(segments()).toHaveLength(shown)
    if (shown === 0)
      expect(within(topLine()).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    else expect(within(topLine()).queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('stays on the final review without its count, which the review has', async () => {
    await openOrder({ lines: mixed() })
    for (let step = 0; step < 3; step += 1) await userEvent.click(next())

    expect(topLine()).toHaveTextContent('Priya Ramanathan')
    expect(topLine()).not.toHaveTextContent(/pulled/)
    expect(segments()).toHaveLength(0)
    expect(screen.getByRole('region', { name: 'Final review' })).toHaveTextContent(
      '1 different card pulled · 1 reported · 1 not looked at',
    )
  })
})

describe('OrderDetailPage on a phone: the panel behind "⋯"', () => {
  it('says what the order is, and closes', async () => {
    await openOrder({ lines: mixed() })
    await openPanel()

    expect(panel()).toHaveTextContent(`Order${NUMBER}`)
    expect(panel()).toHaveTextContent('TypeShipping')
    expect(panel()).toHaveTextContent('Pulled4 of 9 cards')

    await userEvent.click(button('Close'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes on a tap beside it', async () => {
    await openOrder()
    await openPanel()
    await userEvent.click(panel().parentElement!)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens the final review', async () => {
    await openOrder({ lines: mixed() })
    await openPanel()
    await userEvent.click(button('See the whole order'))

    expect(screen.getByRole('region', { name: 'Final review' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each([
    ['nothing', null, false],
    ['a pick', 'picked' as const, true],
    ['a report', 'hasIssue' as const, true],
  ])('offers the label after %s: %s', async (_, pickOutcome, isOffered) => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    await openOrder({ lines: [buildLine({ pickOutcome })] })
    await openPanel()

    expect(screen.queryAllByRole('button', { name: 'Print label' })).toHaveLength(isOffered ? 1 : 0)
    if (!isOffered) return
    await userEvent.click(button('Print label'))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
  })

  it('releases the order', async () => {
    vi.mocked(ordersApi.releaseOrder).mockResolvedValue(buildReleased())
    await openOrder()
    await openPanel()
    await userEvent.click(button('Release order'))
    expect(await screen.findByText('Orders list')).toBeInTheDocument()
  })

  it('cannot be closed while releasing, and stays open to try again when that fails', async () => {
    let fail: (error: Error) => void = () => {}
    vi.mocked(ordersApi.releaseOrder).mockReturnValue(new Promise((_, reject) => (fail = reject)))
    await openOrder()
    await openPanel()
    await userEvent.click(button('Release order'))

    expect(button('Releasing…')).toBeDisabled()
    expect(button('Close')).toBeDisabled()
    await userEvent.click(panel().parentElement!)
    expect(panel()).toBeInTheDocument()

    await act(async () => fail(new Error('offline')))
    expect(within(panel()).getByRole('alert')).toHaveTextContent(
      "Couldn't release this order. Try again.",
    )
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(button('Release order')).toBeEnabled()

    await userEvent.click(button('Close'))
    await openPanel()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('OrderDetailPage on a phone: a pick still saving as the panel opens', () => {
  it('leaves the panel open when the card moves on, so a failed release is seen', async () => {
    const lines = [buildLine({ id: 1 }), buildLine({ id: 2, productName: 'Second Card' })]
    let save: (order: ordersApi.OrderDetail) => void = () => {}
    vi.mocked(ordersApi.recordPicked).mockReturnValue(new Promise((resolve) => (save = resolve)))
    vi.mocked(ordersApi.releaseOrder).mockRejectedValue(new Error('offline'))
    await openOrder({ lines })
    await userEvent.click(button('Picked'))
    await openPanel()
    await userEvent.click(button('Release order'))

    await act(async () =>
      save(
        buildOrder({
          customerName: 'Priya Ramanathan',
          lines: [{ ...lines[0], pickOutcome: 'picked' }, lines[1]],
        }),
      ),
    )

    expect(await screen.findByRole('article', { name: /Second Card/ })).toBeInTheDocument()
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(
      "Couldn't release this order. Try again.",
    )
  })
})

describe('OrderDetailPage on a phone: finishing that fails', () => {
  async function finish() {
    vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
    vi.mocked(ordersApi.finishOrder).mockRejectedValueOnce(new Error('offline'))
    await openOrder({ lines: [buildLine({ pickOutcome: 'picked' })] })
    await userEvent.click(next())
    await userEvent.click(button(/^finish picking/i))
  }

  it('says so on the review, and can be tried again', async () => {
    await finish()
    const review = within(screen.getByRole('region', { name: 'Final review' }))
    expect(await review.findByRole('alert')).toHaveTextContent(
      "Couldn't finish this order. Try again.",
    )

    vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
    await userEvent.click(button(/^finish picking/i))
    expect(await screen.findByText('Pick complete')).toBeInTheDocument()
  })

  it('stops saying so once the picker goes back to the cards', async () => {
    await finish()
    await screen.findByRole('alert')
    await userEvent.click(button('Back to the cards'))
    await userEvent.click(next())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('later, once the picker has', () => {
    async function finishSlowly() {
      let fail: (error: Error) => void = () => {}
      vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
      vi.mocked(ordersApi.finishOrder).mockReturnValue(new Promise((_, reject) => (fail = reject)))
      await openOrder({ lines: [buildLine({ pickOutcome: 'picked' })] })
      await userEvent.click(next())
      await userEvent.click(button(/^finish picking/i))
      await waitFor(() => expect(ordersApi.finishOrder).toHaveBeenCalled())
      return () => act(async () => fail(new Error('offline')))
    }

    it('gone back to a card, says so there', async () => {
      const fail = await finishSlowly()
      await userEvent.click(button('Back to the cards'))
      await fail()
      expect(screen.getByRole('article')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't finish this order. Try again.")
    })

    it.each(['Close', 'See the whole order'])(
      'opened "⋯", still says so after %s',
      async (leaves) => {
        const fail = await finishSlowly()
        await openPanel()
        await fail()
        await userEvent.click(button(leaves))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent(
          "Couldn't finish this order. Try again.",
        )
      },
    )
  })
})

it('opens the panel again when a release fails as the phone is turned away and back', async () => {
  const media = installMatchMedia(390)
  let fail: (error: Error) => void = () => {}
  vi.mocked(ordersApi.releaseOrder).mockReturnValue(new Promise((_, reject) => (fail = reject)))
  await openOrder()
  await openPanel()
  await userEvent.click(button('Release order'))
  act(() => media.setWidth(844))
  await act(async () => fail(new Error('offline')))
  act(() => media.setWidth(390))
  expect(within(panel()).getByRole('alert')).toHaveTextContent(
    "Couldn't release this order. Try again.",
  )
})
