import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import App from '../../src/App'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import * as dashboardApi from '../../src/features/dashboard/dashboardApi'
import * as importApi from '../../src/features/import/importApi'
import * as ordersApi from '../../src/features/orders/ordersApi'
import * as packingApi from '../../src/features/packing/packingApi'
import * as adminApi from '../../src/features/admin/adminApi'
import { installMatchMedia } from '../support/matchMedia'
import type { MatchMediaController } from '../support/matchMedia'

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof authApi>()),
  me: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('../../src/features/dashboard/dashboardApi', async (original) => ({
  ...(await original<typeof dashboardApi>()),
  getDashboard: vi.fn(),
}))
vi.mock('../../src/features/import/importApi', async (original) => ({
  ...(await original<typeof importApi>()),
  getNewOrdersFromTcgplayer: vi.fn(),
  getImportSettings: vi.fn(),
}))
vi.mock('../../src/features/orders/ordersApi', async (original) => ({
  ...(await original<typeof ordersApi>()),
  getOrders: vi.fn(),
  getOrderDetail: vi.fn(),
}))
vi.mock('../../src/features/packing/packingApi', async (original) => ({
  ...(await original<typeof packingApi>()),
  getAwaitingPacking: vi.fn(),
  resolvePackingCode: vi.fn(),
  markPacked: vi.fn(),
}))
vi.mock('../../src/features/admin/adminApi', async (original) => ({
  ...(await original<typeof adminApi>()),
  listEmployees: vi.fn(),
}))

const COMPUTER = 1280
const PHONE = 390

function counts(ready: number, waiting: number): dashboardApi.DashboardData {
  return {
    hasOrders: true,
    // The navigation counts both types together.
    readyToPick: {
      inStorePickup: { count: 1, next: null },
      shipping: { count: ready - 1, next: null },
    },
    needsAttention: { count: 0, first: null },
    beingPicked: { count: 0, first: [] },
    waitingToBePacked: waiting,
    activeClaim: null,
    importedTypes: ['inStorePickup', 'shipping'],
  }
}

let screenSize: MatchMediaController

function renderApp(path: string, width: number, role = 'ManagerAdmin') {
  screenSize = installMatchMedia(width)
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Robin Reed', role })
  const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

const mainNav = () => screen.findByRole('navigation', { name: 'Main' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(dashboardApi.getDashboard).mockResolvedValue(counts(7, 3))
  vi.mocked(ordersApi.getOrders).mockResolvedValue([])
  vi.mocked(packingApi.getAwaitingPacking).mockResolvedValue([])
  vi.mocked(adminApi.listEmployees).mockResolvedValue([])
  vi.mocked(authApi.logout).mockResolvedValue(undefined)
  vi.mocked(importApi.getImportSettings).mockResolvedValue({
    readyToShip: true,
    processing: false,
    received: true,
  })
})

afterEach(() => screenSize.restore())

describe('navigation on a computer', () => {
  it('shows the four pages, with orders ready to pick and orders waiting to be packed', async () => {
    renderApp('/orders', COMPUTER)
    const nav = await mainNav()

    expect(await within(nav).findByRole('link', { name: 'Orders 7' })).toHaveAttribute(
      'href',
      '/orders',
    )
    expect(within(nav).getByRole('link', { name: 'Packing 3' })).toHaveAttribute('href', '/packing')
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(nav).getByRole('link', { name: 'Import' })).toHaveAttribute('href', '/import')
    expect(within(nav).queryByRole('link', { name: 'More' })).not.toBeInTheDocument()
  })

  it('marks only the current page', async () => {
    renderApp('/orders', COMPUTER)
    const nav = await mainNav()

    expect(await within(nav).findByRole('link', { name: /Orders/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('marks Packing when a scanned label opens an order at the desk', async () => {
    renderApp('/packing/123', COMPUTER)

    expect(await within(await mainNav()).findByRole('link', { name: /Packing/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('shows no count when there is nothing to count or the counts fail to load', async () => {
    vi.mocked(dashboardApi.getDashboard).mockRejectedValue(new Error('down'))
    renderApp('/orders', COMPUTER)
    const nav = await mainNav()

    await screen.findByText('No orders yet')
    expect(within(nav).getByRole('link', { name: 'Orders' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Packing' })).toBeInTheDocument()
  })

  it("keeps Manage Employees and Log out under a manager's name", async () => {
    const user = userEvent.setup()
    renderApp('/orders', COMPUTER)
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: /Robin/ }))
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Manage Employees' }))
    expect(await screen.findByRole('heading', { name: 'Manage Employees' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it('offers a picker no Manage Employees', async () => {
    const user = userEvent.setup()
    renderApp('/orders', COMPUTER, 'Picker')
    await user.click(await screen.findByRole('button', { name: /Robin/ }))
    expect(screen.queryByRole('link', { name: 'Manage Employees' })).not.toBeInTheDocument()
  })

  it('closes the name menu on Escape and on a click elsewhere', async () => {
    const user = userEvent.setup()
    renderApp('/orders', COMPUTER)
    const name = await screen.findByRole('button', { name: /Robin/ })

    await user.click(name)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()

    await user.click(name)
    await user.click(screen.getByRole('heading', { name: 'Orders' }))
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it('says so when logging out fails, and tries again', async () => {
    vi.mocked(authApi.logout).mockRejectedValueOnce(new Error('down'))
    const user = userEvent.setup()
    renderApp('/log-out', COMPUTER)

    expect(await screen.findByRole('alert')).toHaveTextContent(/still logged in/i)
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('logs out to the PIN screen', async () => {
    const user = userEvent.setup()
    const router = renderApp('/orders', COMPUTER)
    await user.click(await screen.findByRole('button', { name: /Robin/ }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    // Logging back in must open Home, not log the next person straight out again.
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('asks before logging out in the middle of an import', async () => {
    const user = userEvent.setup()
    vi.mocked(importApi.getNewOrdersFromTcgplayer).mockImplementation(async function* () {
      yield* []
      await new Promise(() => {})
    })
    renderApp('/import', COMPUTER)
    await user.click(await screen.findByRole('button', { name: 'Get new orders' }))
    await user.click(screen.getByRole('button', { name: /Robin/ }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))

    await user.click(await screen.findByRole('button', { name: 'Stay and continue' }))
    expect(authApi.logout).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /Robin/ }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await user.click(await screen.findByRole('button', { name: 'Leave and stop' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('updates the packing count when an order is packed', async () => {
    const user = userEvent.setup()
    const order: packingApi.PackingView = {
      orderId: 12,
      tcgplayerOrderId: 'SYN-0012-A1',
      cardCount: 1,
      pickedBy: [],
      pickedAt: null,
      status: 'picked',
      canPack: true,
      blockedReason: null,
      unresolvedProducts: [],
      hasPackingSlip: false,
    } as unknown as packingApi.PackingView
    vi.mocked(packingApi.resolvePackingCode).mockResolvedValue(order)
    vi.mocked(packingApi.markPacked).mockResolvedValue({ ...order, canPack: false })
    renderApp('/packing', COMPUTER)
    const nav = await mainNav()
    await within(nav).findByRole('link', { name: 'Packing 3' })

    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(counts(7, 2))
    await user.type(screen.getByLabelText(/scan a label/i), '12{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Mark packed' }))

    expect(await within(nav).findByRole('link', { name: 'Packing 2' })).toBeInTheDocument()
  })
})

describe('navigation on a phone', () => {
  it('shows Home, Orders, Import and More at the bottom, and no name menu', async () => {
    renderApp('/orders', PHONE)
    const nav = await mainNav()

    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Home', 'Orders', 'Import', 'More'])
    expect(screen.queryByRole('button', { name: /Robin/ })).not.toBeInTheDocument()
  })

  it.each(['/more', '/packing', '/admin'])('marks More as the current page on %s', async (path) => {
    renderApp(path, PHONE)
    const nav = await mainNav()
    expect(within(nav).getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page')
  })

  it('keeps Packing, Manage Employees and Log out in More, and no Delete orders', async () => {
    const user = userEvent.setup()
    renderApp('/more', PHONE)

    expect(await screen.findByRole('link', { name: 'Packing · 3 waiting' })).toHaveAttribute(
      'href',
      '/packing',
    )
    expect(screen.getByRole('link', { name: 'Manage Employees' })).toHaveAttribute('href', '/admin')
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('offers a picker no Manage Employees in More', async () => {
    renderApp('/more', PHONE, 'Picker')
    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Manage Employees' })).not.toBeInTheDocument()
  })

  it('uses the phone layout below 700 px only', async () => {
    renderApp('/orders', 699)
    expect(within(await mainNav()).getByRole('link', { name: 'More' })).toBeInTheDocument()
  })

  it('uses the computer layout at 700 px', async () => {
    renderApp('/orders', 700)
    expect(within(await mainNav()).queryByRole('link', { name: 'More' })).not.toBeInTheDocument()
  })
})

describe('an open order', () => {
  it.each([PHONE, COMPUTER])('hides the main menu and offers Home at %i px', async (width) => {
    vi.mocked(ordersApi.getOrderDetail).mockReturnValue(new Promise(() => {}))
    renderApp('/orders/5', width)

    expect(await screen.findByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })
})

describe('page titles', () => {
  it('shows Home and the name on a phone', async () => {
    renderApp('/', PHONE)
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument()
    expect(screen.getByText('Robin')).toBeInTheDocument()
  })

  it('greets the person on a computer', async () => {
    renderApp('/', COMPUTER)
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Good (morning|afternoon|evening), Robin$/,
      }),
    ).toBeInTheDocument()
  })

  it.each([
    ['/orders', 'Orders'],
    ['/import', 'Import'],
    ['/packing', 'Packing'],
    ['/more', 'More'],
  ])('titles %s %s', async (path, title) => {
    renderApp(path, PHONE)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  })
})
