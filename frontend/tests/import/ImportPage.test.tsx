import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/features/auth/AuthContext'
import * as authApi from '../../src/features/auth/authApi'
import { ImportPage } from '../../src/features/import/ImportPage'
import * as importApi from '../../src/features/import/importApi'

vi.mock('../../src/features/import/importApi', async (original) => ({
  ...(await original<typeof import('../../src/features/import/importApi')>()),
  importPackingSlip: vi.fn(),
  getNewOrdersFromTcgplayer: vi.fn(),
  getImportSettings: vi.fn(),
  saveImportSettings: vi.fn(),
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof authApi>()),
  me: vi.fn(),
}))

async function* snapshots(...items: importApi.ImportSnapshot[]) {
  for (const item of items) yield item
}

async function renderImportPage(initialEntries = ['/import'], initialIndex?: number) {
  const router = createMemoryRouter(
    [
      {
        path: '/import',
        // Stands in for the navigation, which is how people leave this page.
        element: (
          <>
            <Link to="/">Home</Link>
            <ImportPage />
          </>
        ),
      },
      { path: '/', element: <p>Dashboard destination</p> },
    ],
    { initialEntries, initialIndex },
  )
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  await screen.findByRole('heading', { name: 'What gets imported' })
  return router
}

async function renderImportPageInStrictMode() {
  const router = createMemoryRouter([{ path: '/import', element: <ImportPage /> }], {
    initialEntries: ['/import'],
  })
  render(
    <StrictMode>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </StrictMode>,
  )
  await screen.findByRole('heading', { name: 'What gets imported' })
}

function pendingImport() {
  return vi.mocked(importApi.importPackingSlip).mockImplementation(async function* (
    _file: File,
    _fulfillmentType: unknown,
    signal?: AbortSignal,
  ) {
    yield { ...base, status: 'inProgress', ordersProcessed: 1 }
    await new Promise<void>((_resolve, reject) => {
      signal?.addEventListener(
        'abort',
        () => reject(new DOMException('The operation was aborted.', 'AbortError')),
        { once: true },
      )
    })
  })
}
const startingSettings: importApi.ImportSettings = {
  readyToShip: true,
  processing: false,
  received: true,
}

function signInAs(role: string) {
  vi.mocked(authApi.me).mockResolvedValue({ employeeId: 1, displayName: 'Robin', role })
}

const base: importApi.ImportSnapshot = {
  status: 'completed',
  ordersDetected: 2,
  ordersProcessed: 2,
  succeededCount: 1,
  failedCount: 1,
  attemptFailureCode: null,
  attemptFailureMessage: null,
  operationFailureMessage: null,
  results: [
    {
      sourceOrderIdentifier: 'A-1',
      outcome: 'succeeded',
      failureCode: null,
      failureMessage: null,
      resultingOrderId: 1,
      fulfillmentType: 'shipping',
    },
    {
      sourceOrderIdentifier: 'A-2',
      outcome: 'rejected',
      failureCode: 'invalidQuantity',
      failureMessage: "Order 'A-2': Quantity must be positive.",
      resultingOrderId: null,
      fulfillmentType: null,
    },
  ],
}

describe('ImportPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    signInAs('Picker')
    vi.mocked(importApi.getImportSettings).mockResolvedValue(startingSettings)
  })

  it('submits a file and renders progress and specific per-order outcomes', async () => {
    vi.mocked(importApi.importPackingSlip).mockReturnValue(
      snapshots({ ...base, status: 'inProgress', ordersProcessed: 1 }, base),
    )
    await renderImportPage()
    await userEvent.upload(
      screen.getByLabelText(/packing slip/i),
      new File(['pdf'], 'orders.pdf', { type: 'application/pdf' }),
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import/i }))
    expect(await screen.findByText('1 new order')).toBeInTheDocument()
    expect(screen.getByText('1 shipping order')).toBeInTheDocument()
    expect(screen.getByText('1 order not imported')).toBeInTheDocument()
    expect(screen.getByText("Order 'A-2': Quantity must be positive.")).toBeInTheDocument()
    expect(screen.getByText(/Quantity must be positive/)).toBeInTheDocument()
    expect(screen.getByText(/2 of 2/)).toBeInTheDocument()
  })

  it('settles and re-enables submission under React Strict Mode effect replay', async () => {
    vi.mocked(importApi.importPackingSlip).mockReturnValue(snapshots(base))
    await renderImportPageInStrictMode()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))

    expect(await screen.findByText(/2 of 2/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import orders/i })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /cancel import/i })).not.toBeInTheDocument()
  })
  it.each([
    ['summaryMismatch', 'summary'],
    ['unreadablePdf', 'could not be read'],
  ])('shows attempt feedback for %s', async (code, text) => {
    vi.mocked(importApi.importPackingSlip).mockReturnValue(
      snapshots({
        ...base,
        attemptFailureCode: code,
        attemptFailureMessage: 'The file could not be read; summary differs.',
      }),
    )
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import/i }))
    expect(await screen.findByText(new RegExp(text, 'i'))).toBeInTheDocument()
  })
  it.each([
    ['failed', 'completed orders remain imported'],
    ['interrupted', 'incomplete and potentially stale'],
  ])('shows retry guidance for %s', async (status, text) => {
    vi.mocked(importApi.importPackingSlip).mockReturnValue(
      snapshots({
        ...base,
        status: status as importApi.ImportSnapshot['status'],
        operationFailureMessage: status === 'failed' ? 'The import could not be completed.' : null,
      }),
    )
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import/i }))
    expect(await screen.findByText(new RegExp(text, 'i'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('keeps running when cancellation is declined and shows Cancelled after confirmation', async () => {
    const importMock = pendingImport()
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    expect(await screen.findByText(/1 of 2/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/completed orders remain imported/i)
    await userEvent.click(screen.getByRole('button', { name: /keep importing/i }))
    expect(screen.getByRole('button', { name: /cancel import/i })).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
    await userEvent.click(screen.getByRole('button', { name: /stop import/i }))

    expect(await screen.findByText(/import cancelled/i)).toBeInTheDocument()
    expect(screen.getByText(/remaining processing stopped/i)).toBeInTheDocument()
    expect(screen.getByText(/you can safely retry/i)).toBeInTheDocument()
    expect(screen.queryByText(/press get new orders to try again/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(true)
  })

  it('shows Cancel Import with the packing-slip progress during a PDF import, not under Get new orders', async () => {
    pendingImport()
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    const progress = await screen.findByText(/1 of 2 orders processed/)

    const cancel = screen.getByRole('button', { name: /cancel import/i })
    const fallbackSection = screen
      .getByRole('heading', { name: /tcgplayer not working\?/i })
      .closest('section')
    expect(fallbackSection).toContainElement(cancel)
    expect(fallbackSection).toContainElement(progress)
    expect(
      screen.getByRole('button', { name: /get new orders/i }).parentElement,
    ).not.toContainElement(cancel)
    expect(screen.getByRole('button', { name: /importing/i }).compareDocumentPosition(cancel)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(cancel.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('guards application navigation and aborts before confirmed navigation', async () => {
    const importMock = pendingImport()
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    await screen.findByText(/1 of 2/)

    await userEvent.click(screen.getByRole('link', { name: 'Home' }))
    await userEvent.click(screen.getByRole('button', { name: /stay and continue/i }))
    expect(
      screen.getByRole('heading', {
        name: /tcgplayer not working\?/i,
      }),
    ).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(false)

    await userEvent.click(screen.getByRole('link', { name: 'Home' }))
    await userEvent.click(screen.getByRole('button', { name: /leave and stop/i }))
    expect(await screen.findByText(/dashboard destination/i)).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(true)
  })

  it('guards browser-history navigation and registers beforeunload only while running', async () => {
    const importMock = pendingImport()
    const router = await renderImportPage(['/', '/import'], 1)
    const beforeRunning = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeRunning)
    expect(beforeRunning.defaultPrevented).toBe(false)

    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    await screen.findByText(/1 of 2/)

    const whileRunning = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(whileRunning)
    expect(whileRunning.defaultPrevented).toBe(true)

    await router.navigate(-1)
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /leave and stop/i }))
    expect(await screen.findByText(/dashboard destination/i)).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(true)
  })

  describe('Get new orders from TCGplayer', () => {
    const duplicate = (id: string): importApi.ImportOrderResult => ({
      sourceOrderIdentifier: id,
      outcome: 'rejected',
      failureCode: 'duplicateOrder',
      failureMessage: 'Already imported.',
      resultingOrderId: null,
      fulfillmentType: null,
    })

    function pendingApiImport() {
      return vi.mocked(importApi.getNewOrdersFromTcgplayer).mockImplementation(async function* (
        signal?: AbortSignal,
      ) {
        yield { ...base, status: 'inProgress', ordersProcessed: 1 }
        await new Promise<void>((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => reject(new DOMException('The operation was aborted.', 'AbortError')),
            { once: true },
          )
        })
      })
    }

    it('offers Get new orders as the primary action and packing-slip upload as the fallback', async () => {
      await renderImportPage()
      const primary = screen.getByRole('button', { name: /get new orders/i })
      const fallbackHeading = screen.getByRole('heading', {
        name: /tcgplayer not working\?/i,
      })
      expect(primary.compareDocumentPosition(fallbackHeading)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
      expect(screen.getByLabelText(/packing slip/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^import orders$/i })).toBeInTheDocument()
    })

    it('shows API results directly under Get new orders, before the packing-slip section', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      const progress = await screen.findByText(/2 of 2 orders processed/)
      const primary = screen.getByRole('button', { name: /get new orders/i })
      const fallbackHeading = screen.getByRole('heading', {
        name: /tcgplayer not working\?/i,
      })
      expect(primary.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(progress.compareDocumentPosition(fallbackHeading)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
    })

    it('shows PDF results with the packing-slip section, after its Import orders button', async () => {
      vi.mocked(importApi.importPackingSlip).mockReturnValue(snapshots(base))
      await renderImportPage()
      await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
      await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
      await userEvent.click(screen.getByRole('button', { name: /^import orders$/i }))
      const progress = await screen.findByText(/2 of 2 orders processed/)
      const fallbackHeading = screen.getByRole('heading', {
        name: /tcgplayer not working\?/i,
      })
      const pdfButton = screen.getByRole('button', { name: /^import orders$/i })
      expect(fallbackHeading.compareDocumentPosition(progress)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
      expect(pdfButton.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    // 023: a PDF doesn't say which type it holds, and there is no "unknown" order.
    it('waits for a file and a type, and sends the type chosen', async () => {
      vi.mocked(importApi.importPackingSlip).mockReturnValue(snapshots(base))
      await renderImportPage()
      const importOrders = screen.getByRole('button', { name: 'Import orders' })
      expect(importOrders).toBeDisabled()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()

      const file = new File(['x'], 'pickups.pdf')
      await userEvent.upload(screen.getByLabelText(/packing slip/i), file)
      expect(importOrders).toBeDisabled()
      expect(
        screen.getByRole('group', { name: 'What kind of orders are in it?' }),
      ).toBeInTheDocument()
      for (const type of screen.getAllByRole('radio')) expect(type).not.toBeChecked()

      await userEvent.click(screen.getByRole('radio', { name: 'In-store pickup' }))
      await userEvent.click(importOrders)

      expect(importApi.importPackingSlip).toHaveBeenCalledWith(
        file,
        'inStorePickup',
        expect.any(AbortSignal),
      )
    })

    it('asks for the type again when another file is chosen', async () => {
      vi.mocked(importApi.importPackingSlip).mockReturnValue(snapshots(base))
      await renderImportPage()
      const input = screen.getByLabelText(/packing slip/i)
      await userEvent.upload(input, new File(['x'], 'shipping.pdf'))
      await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))

      await userEvent.upload(input, new File(['y'], 'pickups.pdf'))

      for (const type of screen.getAllByRole('radio')) expect(type).not.toBeChecked()
      expect(screen.getByRole('button', { name: 'Import orders' })).toBeDisabled()
    })

    it('shows No file chosen until a packing slip is picked, then the file name', async () => {
      await renderImportPage()
      expect(screen.getByText('No file chosen')).toBeInTheDocument()
      await userEvent.upload(
        screen.getByLabelText(/packing slip/i),
        new File(['pdf'], 'orders.pdf', { type: 'application/pdf' }),
      )
      await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
      expect(screen.getByText('orders.pdf')).toBeInTheDocument()
      expect(screen.queryByText('No file chosen')).not.toBeInTheDocument()
    })

    it('shows progress and then the per-order results', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, status: 'inProgress', ordersProcessed: 1 }, base),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText('1 new order')).toBeInTheDocument()
      expect(screen.getByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(screen.getByText(/2 of 2/)).toBeInTheDocument()
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
      expect(importApi.importPackingSlip).not.toHaveBeenCalled()
    })

    it('shows No new orders when nothing was detected', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          ordersDetected: 0,
          ordersProcessed: 0,
          succeededCount: 0,
          failedCount: 0,
          results: [],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText(/no new orders/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.queryByText(/import failed/i)).not.toBeInTheDocument()
    })

    it('shows No new orders and one already-imported line when every result is already imported', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          succeededCount: 0,
          failedCount: 2,
          results: [duplicate('D-1'), duplicate('D-2')],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText(/no new orders/i)).toBeInTheDocument()
      expect(screen.getByText('2 already imported')).toBeInTheDocument()
      expect(screen.queryByText('D-1')).not.toBeInTheDocument()
      expect(screen.queryByText('D-2')).not.toBeInTheDocument()
      expect(screen.queryByText(/not imported/i)).not.toBeInTheDocument()
    })

    it("collapses already-imported results into one line and still says what came in and what didn't", async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          ordersDetected: 4,
          ordersProcessed: 4,
          failedCount: 3,
          results: [duplicate('D-1'), ...base.results, duplicate('D-2')],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText('2 already imported')).toBeInTheDocument()
      expect(screen.queryByText('D-1')).not.toBeInTheDocument()
      expect(screen.queryByText('D-2')).not.toBeInTheDocument()
      expect(screen.queryByText('Already imported.')).not.toBeInTheDocument()
      expect(screen.getByText('1 order not imported')).toBeInTheDocument()
      expect(screen.getByText('1 new order')).toBeInTheDocument()
      expect(screen.getByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(screen.getByText(/4 of 4 orders processed/)).toBeInTheDocument()
      expect(screen.queryByText(/failed/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
    })

    it('shows no already-imported line when the API press had none', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      await screen.findByText('1 new order')
      expect(screen.queryByText(/already imported/i)).not.toBeInTheDocument()
    })

    it('counts already-imported orders on a PDF import too', async () => {
      vi.mocked(importApi.importPackingSlip).mockReturnValue(
        snapshots({
          ...base,
          succeededCount: 0,
          failedCount: 2,
          results: [duplicate('D-1'), duplicate('D-2')],
        }),
      )
      await renderImportPage()
      await userEvent.upload(
        screen.getByLabelText(/packing slip/i),
        new File(['pdf'], 'orders.pdf', { type: 'application/pdf' }),
      )
      await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
      await userEvent.click(screen.getByRole('button', { name: /^import orders$/i }))
      expect(await screen.findByText('2 already imported')).toBeInTheDocument()
      expect(screen.queryByText(/not imported/i)).not.toBeInTheDocument()
    })

    it('does not show No new orders when some results are not duplicates', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, results: [duplicate('D-1'), ...base.results] }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      await screen.findByText('1 already imported')
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
    })

    it.each([
      [
        'zero detected orders',
        { ordersDetected: 0, ordersProcessed: 0, failedCount: 0, results: [] },
        /0 of 0 orders processed/,
      ],
      [
        'only duplicates',
        { failedCount: 2, results: [duplicate('D-1'), duplicate('D-2')] },
        /2 of 2 orders processed/,
      ],
    ] as const)(
      'does not show No new orders for a PDF import with %s',
      async (_name, overrides, progress) => {
        vi.mocked(importApi.importPackingSlip).mockReturnValue(
          snapshots({ ...base, succeededCount: 0, ...overrides, results: [...overrides.results] }),
        )
        await renderImportPage()
        await userEvent.upload(
          screen.getByLabelText(/packing slip/i),
          new File(['pdf'], 'orders.pdf', { type: 'application/pdf' }),
        )
        await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
        await userEvent.click(screen.getByRole('button', { name: /^import orders$/i }))
        expect(await screen.findByText(progress)).toBeInTheDocument()
        expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
      },
    )

    const attemptFailure = (code: string, message: string): importApi.ImportSnapshot => ({
      ...base,
      status: 'failed',
      ordersDetected: 0,
      ordersProcessed: 0,
      succeededCount: 0,
      failedCount: 0,
      attemptFailureCode: code,
      attemptFailureMessage: message,
      results: [],
    })

    it.each([
      [
        'tcgplayerNotConfigured',
        "Getting orders from TCGplayer isn't set up here. Use packing-slip upload instead.",
      ],
      [
        'tcgplayerUnavailable',
        "Couldn't reach TCGplayer. Orders already imported are kept. Try again in a few minutes, or upload a packing slip.",
      ],
      [
        'tcgplayerAccessRefused',
        "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup. You can upload a packing slip meanwhile.",
      ],
    ] as const)(
      'shows the server message verbatim, whose packing-slip advice appears once, for %s',
      async (code, message) => {
        vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
          snapshots(attemptFailure(code, message)),
        )
        await renderImportPage()
        await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent(message)
        expect(alert).not.toHaveTextContent('You can still upload a packing slip below.')
        expect(alert.textContent?.match(/packing.slip/gi)).toHaveLength(1)
        expect(screen.queryByText(/didn't understand/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/below still works/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/completed orders remain imported/i)).not.toBeInTheDocument()
      },
    )

    it('leads a responseInvalid failure with plain language and keeps the server detail underneath', async () => {
      const detail = "TCGplayer has no order status named 'Ready To Ship'."
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots(attemptFailure('tcgplayerResponseInvalid', detail)),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      const lead = await screen.findByText(
        "TCGplayer sent a reply the app didn't understand. A manager should check the TCGplayer setup.",
      )
      const detailLine = screen.getByText(detail)
      expect(lead.compareDocumentPosition(detailLine)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(detailLine).toHaveClass('import-alert__detail')
      expect(screen.getByRole('alert')).toHaveTextContent(
        'You can still upload a packing slip below.',
      )
    })

    it('hides 0 of 0 orders processed when the attempt failed before detecting any orders', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots(attemptFailure('tcgplayerUnavailable', "Couldn't reach TCGplayer.")),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      await screen.findByText(/couldn't reach tcgplayer/i)
      expect(screen.queryByText(/orders processed/i)).not.toBeInTheDocument()
    })

    it('has no Retry button after an API failure; pressing Get new orders again retries', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer)
        .mockReturnValueOnce(
          snapshots(attemptFailure('tcgplayerUnavailable', "Couldn't reach TCGplayer.")),
        )
        .mockReturnValueOnce(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      await screen.findByText(/couldn't reach tcgplayer/i)
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      const again = screen.getByRole('button', { name: /get new orders/i })
      expect(again).toBeEnabled()
      await userEvent.click(again)
      expect(await screen.findByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(importApi.getNewOrdersFromTcgplayer).toHaveBeenCalledTimes(2)
      expect(importApi.importPackingSlip).not.toHaveBeenCalled()
    })

    it('shows Interrupted guidance for a lost API connection', async () => {
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, status: 'interrupted' }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText(/incomplete and potentially stale/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /get new orders/i })).toBeEnabled()
    })

    it('keeps running when cancellation is declined and shows Cancelled after confirmation', async () => {
      const importMock = pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      expect(await screen.findByText(/1 of 2/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /import orders/i })).toBeDisabled()

      await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
      await userEvent.click(screen.getByRole('button', { name: /keep importing/i }))
      expect(importMock.mock.calls[0][0]?.aborted).toBe(false)

      await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
      await userEvent.click(screen.getByRole('button', { name: /stop import/i }))
      expect(await screen.findByText(/import cancelled/i)).toBeInTheDocument()
      expect(screen.getByText(/press get new orders to try again\./i)).toBeInTheDocument()
      expect(screen.queryByText(/safely retry/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /get new orders/i })).toBeEnabled()
      expect(importMock.mock.calls[0][0]?.aborted).toBe(true)
    })

    it('keeps Cancel Import under Get new orders during an API import, outside the packing-slip section', async () => {
      pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /getting orders|get new orders/i }))
      await screen.findByText(/1 of 2/)

      const cancel = screen.getByRole('button', { name: /cancel import/i })
      const fallbackSection = screen
        .getByRole('heading', { name: /tcgplayer not working\?/i })
        .closest('section')
      expect(fallbackSection).not.toContainElement(cancel)
      expect(
        screen.getByRole('button', { name: /getting orders/i }).parentElement,
      ).toContainElement(cancel)
      expect(screen.getAllByRole('button', { name: /cancel import/i })).toHaveLength(1)
    })

    it('guards navigation while an API import runs and aborts on confirmed leave', async () => {
      const importMock = pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /get new orders/i }))
      await screen.findByText(/1 of 2/)

      const whileRunning = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(whileRunning)
      expect(whileRunning.defaultPrevented).toBe(true)

      await userEvent.click(screen.getByRole('link', { name: 'Home' }))
      await userEvent.click(screen.getByRole('button', { name: /stay and continue/i }))
      expect(importMock.mock.calls[0][0]?.aborted).toBe(false)

      await userEvent.click(screen.getByRole('link', { name: 'Home' }))
      await userEvent.click(screen.getByRole('button', { name: /leave and stop/i }))
      expect(await screen.findByText(/dashboard destination/i)).toBeInTheDocument()
      expect(importMock.mock.calls[0][0]?.aborted).toBe(true)
    })
  })

  describe('What gets imported', () => {
    function savesSettings() {
      vi.mocked(importApi.saveImportSettings).mockResolvedValue()
    }

    const settingsDialog = () => screen.getByRole('dialog', { name: 'What gets imported' })
    const choice = (name: string) => within(settingsDialog()).getByRole('checkbox', { name })
    const save = () => within(settingsDialog()).getByRole('button', { name: 'Save' })

    async function openSettings() {
      signInAs('ManagerAdmin')
      await renderImportPage()
      await userEvent.click(
        await screen.findByRole('button', { name: 'Change what gets imported' }),
      )
    }

    it('shows everyone the choice, and only a manager can change it', async () => {
      await renderImportPage()

      expect(screen.getByText('Received')).toBeInTheDocument()
      expect(screen.getByText('Ready To Ship')).toBeInTheDocument()
      expect(await screen.findByText('A manager chooses this for the store.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /change/i })).not.toBeInTheDocument()
    })

    it('lists both statuses when Processing is on', async () => {
      vi.mocked(importApi.getImportSettings).mockResolvedValue({
        ...startingSettings,
        processing: true,
      })
      await renderImportPage()
      expect(screen.getByText('Ready To Ship, Processing')).toBeInTheDocument()
    })

    it('says a type that is off is not imported', async () => {
      vi.mocked(importApi.getImportSettings).mockResolvedValue({
        ...startingSettings,
        received: false,
      })
      await renderImportPage()
      expect(screen.getByText('Not imported')).toBeInTheDocument()
      expect(screen.queryByText('Received')).not.toBeInTheDocument()
    })

    it("lets a manager save a new choice, for everyone's next import", async () => {
      savesSettings()
      await openSettings()
      expect(settingsDialog()).toHaveTextContent(
        'Applies to everyone, from the next update on. Orders already here stay.',
      )
      expect(choice('Received')).toBeChecked()
      expect(choice('Ready To Ship')).toBeChecked()
      expect(choice('Processing')).not.toBeChecked()

      await userEvent.click(choice('Processing'))
      await userEvent.click(save())

      expect(importApi.saveImportSettings).toHaveBeenCalledWith({
        ...startingSettings,
        processing: true,
      })
      expect(await screen.findByText('Saved. The next update will use this.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('Ready To Ship, Processing')).toBeInTheDocument()
    })

    it('changes nothing when the manager cancels', async () => {
      await openSettings()
      await userEvent.click(choice('Processing'))
      await userEvent.click(within(settingsDialog()).getByRole('button', { name: 'Cancel' }))

      expect(importApi.saveImportSettings).not.toHaveBeenCalled()
      expect(screen.getByText('Ready To Ship')).toBeInTheDocument()
    })

    it("can't save with nothing chosen", async () => {
      await openSettings()
      await userEvent.click(choice('Received'))
      await userEvent.click(choice('Ready To Ship'))

      expect(screen.getByText('Choose at least one kind of order.')).toBeInTheDocument()
      expect(save()).toBeDisabled()
    })

    it('keeps the choices on screen when saving fails, and can save again', async () => {
      vi.mocked(importApi.saveImportSettings).mockRejectedValueOnce(new Error('down'))
      await openSettings()
      await userEvent.click(choice('Processing'))
      await userEvent.click(save())

      expect(await screen.findByText("Couldn't save. Nothing changed. Try again.")).toBeVisible()
      expect(choice('Processing')).toBeChecked()

      savesSettings()
      await userEvent.click(save())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('says so when the settings cannot be loaded, and tries again', async () => {
      vi.mocked(importApi.getImportSettings).mockRejectedValueOnce(new Error('down'))
      render(
        <AuthProvider>
          <RouterProvider router={createMemoryRouter([{ path: '/', element: <ImportPage /> }])} />
        </AuthProvider>,
      )
      expect(screen.getByText('Loading the import settings…')).toBeInTheDocument()
      expect(await screen.findByText("Couldn't load the import settings.")).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('button', { name: 'Get new orders' })).toBeInTheDocument()
    })

    it('clears the last result when the choice changes, since it was for the old one', async () => {
      savesSettings()
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await openSettings()
      await userEvent.click(within(settingsDialog()).getByRole('button', { name: 'Cancel' }))
      await userEvent.click(screen.getByRole('button', { name: 'Get new orders' }))
      expect(await screen.findByText('1 new order')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Change what gets imported' }))
      await userEvent.click(choice('Processing'))
      await userEvent.click(save())

      await screen.findByText('Saved. The next update will use this.')
      expect(screen.queryByText('1 new order')).not.toBeInTheDocument()
    })

    it('says how many pickups and shipping orders came in', async () => {
      const order = (
        id: string,
        fulfillmentType: importApi.ImportOrderResult['fulfillmentType'],
      ): importApi.ImportOrderResult => ({
        ...base.results[0],
        sourceOrderIdentifier: id,
        fulfillmentType,
      })
      vi.mocked(importApi.getNewOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          results: [
            order('S-1', 'shipping'),
            order('P-1', 'inStorePickup'),
            order('S-2', 'shipping'),
          ],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: 'Get new orders' }))

      expect(await screen.findByText('3 new orders')).toBeInTheDocument()
      expect(screen.getByText('1 pickup, 2 shipping orders')).toBeInTheDocument()
    })
  })
})
