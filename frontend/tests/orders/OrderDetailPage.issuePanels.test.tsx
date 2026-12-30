import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { OrderDetailPage } from '../../src/features/orders/OrderDetailPage'
import * as ordersApi from '../../src/features/orders/ordersApi'
import { buildLabel } from '../support/labels'
import { installMatchMedia } from '../support/matchMedia'
import { buildIssueLine, buildLine, buildOrder, buildReleased } from '../support/orderBuilders'

vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof import('../../src/features/orders/ordersApi')>()),
  getOrderDetail: vi.fn(),
  recordPicked: vi.fn(),
  reportIssue: vi.fn(),
  getOrderLabel: vi.fn(),
  finishOrder: vi.fn(),
}))
vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

vi.mock('jsbarcode', () => ({ default: vi.fn() }))
vi.mock('qrcode-generator', () => ({
  default: () => ({ addData: vi.fn(), make: vi.fn(), createSvgTag: () => '<svg />' }),
}))

const REPORT_FAILED = "Couldn't save this issue. Try again."
const PICK_FAILED = "Couldn't save this pick. Try again."

const plain = buildLine({ id: 1, productName: 'First Card (0714)', collectorNumber: '#714' })
const reported = buildIssueLine({ id: 1, productName: 'First Card' })
const second = buildLine({ id: 2, productName: 'Second Card' })

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tap = (name: string | RegExp) => userEvent.click(button(name))
const form = () => screen.getByRole('dialog', { name: 'Report issue' })
const details = () => screen.getByRole('dialog', { name: 'Reported issue' })
const note = () => screen.getByLabelText('Note (optional)')
const tapBeside = (panel: HTMLElement) => userEvent.click(panel.parentElement!)

async function openOrder(first = plain) {
  vi.mocked(ordersApi.getOrderDetail).mockResolvedValue(buildOrder({ lines: [first, second] }))
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/orders/1']}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
  await screen.findAllByRole('article')
}

/** The next save waits, then ends as the test says. */
function hold(save: typeof ordersApi.recordPicked | typeof ordersApi.reportIssue) {
  let end: { resolve: (order: ordersApi.OrderDetail) => void; reject: (error: Error) => void }
  vi.mocked(save).mockReturnValueOnce(
    new Promise<ordersApi.OrderDetail>((resolve, reject) => (end = { resolve, reject })),
  )
  return {
    saves: (first: ordersApi.OrderLineDetail) =>
      act(async () => end.resolve(buildOrder({ lines: [first, second] }))),
    fails: () => act(async () => end.reject(new Error('offline'))),
  }
}

let media: ReturnType<typeof installMatchMedia>
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Sam', role: 'Picker' })
  media = installMatchMedia(390)
})

describe('OrderDetailPage on a phone: the report form in its panel', () => {
  async function writeReport() {
    await openOrder()
    await tap('Report issue')
    await userEvent.selectOptions(screen.getByLabelText('Issue type'), 'damaged')
    await userEvent.type(note(), 'Corner is bent.')
  }

  it('names the card, and shows the issue on it once saved', async () => {
    await writeReport()
    expect(form()).toHaveTextContent(/First Card(?! \(0714)/)

    const report = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    await report.saves(reported)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'First Card' })).toBeInTheDocument()
    expect(button(/Card Not Found/)).toBeInTheDocument()
  })

  it('keeps everything typed when it cannot be saved, and can be tried again', async () => {
    await writeReport()
    const report = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    await report.fails()

    expect(within(form()).getByRole('alert')).toHaveTextContent(REPORT_FAILED)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(note()).toHaveValue('Corner is bent.')
    expect(screen.getByLabelText('Issue type')).toHaveValue('damaged')

    const again = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await again.saves(reported)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('forgets a failure once it is cancelled', async () => {
    await writeReport()
    const report = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    await report.fails()
    await tap('Cancel')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await tap('Report issue')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('ignores a tap beside it, and records nothing when cancelled', async () => {
    await writeReport()
    await tapBeside(form())
    expect(note()).toHaveValue('Corner is bent.')

    await tap('Cancel')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ordersApi.reportIssue).not.toHaveBeenCalled()
  })

  it('cannot be closed or changed while saving', async () => {
    await writeReport()
    hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    expect(button('Cancel')).toBeDisabled()
    expect(note()).toBeDisabled()
  })

  it('keeps the card on a swipe across the panel', async () => {
    await writeReport()
    fireEvent.touchStart(form(), { touches: [{ clientX: 300 }] })
    fireEvent.touchEnd(form(), { changedTouches: [{ clientX: 20 }] })
    expect(note()).toHaveValue('Corner is bent.')
  })

  it('says a report failed on the list, when the phone was turned meanwhile', async () => {
    await writeReport()
    const report = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    act(() => media.setWidth(844))
    await report.fails()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't report that issue.")
  })
})

describe('OrderDetailPage on a phone: a report that fails once its panel is gone', () => {
  async function reportAndTurnBack() {
    await openOrder()
    await tap('Report issue')
    const report = hold(ordersApi.reportIssue)
    await tap('Submit Issue')
    act(() => media.setWidth(844))
    act(() => media.setWidth(390))
    await report.fails()
  }

  it('says so on the card, and not in a new report', async () => {
    await reportAndTurnBack()
    expect(screen.getByRole('alert')).toHaveTextContent(REPORT_FAILED)
    await tap('Report issue')
    expect(form()).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('stops saying so once the picker leaves the card', async () => {
    await reportAndTurnBack()
    await tap('Skip')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

it('leaves no message about a card behind when the order turns out to be deleted', async () => {
  await openOrder()
  const pick = hold(ordersApi.recordPicked)
  await tap('Picked')
  await tap('Skip')
  await pick.fails()
  vi.mocked(ordersApi.recordPicked).mockRejectedValueOnce(new ordersApi.OrderNotFoundError())
  await tap('Picked')
  expect(screen.getByRole('alert')).toHaveTextContent('This order no longer exists.')
})

it('leaves no message about a card behind once the pick has ended', async () => {
  vi.mocked(ordersApi.getOrderLabel).mockResolvedValue(buildLabel())
  vi.mocked(ordersApi.finishOrder).mockResolvedValue(buildReleased())
  await openOrder({ ...plain, pickOutcome: 'picked' })
  const pick = hold(ordersApi.recordPicked)
  await tap('Next')
  await tap('Picked')
  await tap('Review')
  await pick.fails()
  await tap(/^finish picking/i)
  expect(await screen.findByText('Pick complete')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

describe('OrderDetailPage on a phone: the reported issue in its panel', () => {
  async function openDetails() {
    await openOrder(reported)
    await tap(/Card Not Found/)
  }

  it('stays open and says so when Resolved cannot be saved, then moves on when it can', async () => {
    await openDetails()
    const pick = hold(ordersApi.recordPicked)
    await tap('Resolved')
    await pick.fails()
    expect(within(details()).getByRole('alert')).toHaveTextContent(PICK_FAILED)
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    const again = hold(ordersApi.recordPicked)
    await tap('Resolved')
    await again.saves({ ...plain, pickOutcome: 'picked' })
    expect(screen.getByRole('heading', { name: 'Second Card' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['Close', 'Edit report'])('drops that message on %s', async (leaves) => {
    await openDetails()
    const pick = hold(ordersApi.recordPicked)
    await tap('Resolved')
    await pick.fails()
    await tap(leaves)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('cannot be closed while saving, by its button or beside it', async () => {
    await openDetails()
    hold(ordersApi.recordPicked)
    await tap('Resolved')
    expect(button('Close')).toBeDisabled()
    await tapBeside(details())
    expect(details()).toBeInTheDocument()
  })

  it('starts Edit report from the current report', async () => {
    await openDetails()
    await tap('Edit report')
    expect(form()).toBeInTheDocument()
    expect(screen.getByLabelText('Issue type')).toHaveValue('cardNotFound')
  })
})

it('keeps the form in its row on a computer', async () => {
  media.setWidth(1280)
  await openOrder()
  await userEvent.click(screen.getAllByRole('button', { name: 'Report issue' })[0])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    within(screen.getByRole('article', { name: /First Card/ })).getByLabelText('Issue type'),
  ).toBeInTheDocument()
})
