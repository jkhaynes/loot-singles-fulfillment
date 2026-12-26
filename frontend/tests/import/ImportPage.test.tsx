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
  updateOrdersFromTcgplayer: vi.fn(),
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

/** The progress line, whose numbers are elements of their own. */
const checked = (processed: number, detected: number) => (_text: string, element: Element | null) =>
  element?.tagName === 'P' && element.textContent === `${processed} of ${detected} orders checked`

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
  closed: [],
  reopenedCount: 0,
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
    expect(screen.getByText(checked(2, 2))).toBeInTheDocument()
  })

  it('settles and re-enables submission under React Strict Mode effect replay', async () => {
    vi.mocked(importApi.importPackingSlip).mockReturnValue(snapshots(base))
    await renderImportPageInStrictMode()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))

    expect(await screen.findByText(checked(2, 2))).toBeInTheDocument()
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
    expect(await screen.findByText(checked(1, 2))).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Changes made so far stay. The rest of the new orders will not come in.',
    )
    await userEvent.click(screen.getByRole('button', { name: /keep importing/i }))
    expect(screen.getByRole('button', { name: /cancel import/i })).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: /cancel import/i }))
    await userEvent.click(screen.getByRole('button', { name: /stop import/i }))

    expect(await screen.findByText('Import cancelled.')).toBeInTheDocument()
    expect(
      screen.getByText('1 order came in before it stopped. Press Import orders to try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import orders' })).toBeEnabled()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(true)
  })

  it('puts Cancel import where the Import orders button was, with the progress under it', async () => {
    pendingImport()
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    const progress = await screen.findByText(checked(1, 2))

    const cancel = screen.getByRole('button', { name: /cancel import/i })
    const fallbackSection = screen
      .getByRole('heading', { name: /tcgplayer not working\?/i })
      .closest('section')
    expect(fallbackSection).toContainElement(cancel)
    expect(fallbackSection).toContainElement(progress)
    expect(screen.queryByRole('button', { name: 'Import orders' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update orders' })).toBeDisabled()
    expect(cancel.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('guards application navigation and aborts before confirmed navigation', async () => {
    const importMock = pendingImport()
    await renderImportPage()
    await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
    await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
    await userEvent.click(screen.getByRole('button', { name: /import orders/i }))
    await screen.findByText(checked(1, 2))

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
    await screen.findByText(checked(1, 2))

    const whileRunning = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(whileRunning)
    expect(whileRunning.defaultPrevented).toBe(true)

    await router.navigate(-1)
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /leave and stop/i }))
    expect(await screen.findByText(/dashboard destination/i)).toBeInTheDocument()
    expect(importMock.mock.calls[0][2]?.aborted).toBe(true)
  })

  describe('Update orders from TCGplayer', () => {
    const duplicate = (id: string): importApi.ImportOrderResult => ({
      sourceOrderIdentifier: id,
      outcome: 'rejected',
      failureCode: 'duplicateOrder',
      failureMessage: 'Already imported.',
      resultingOrderId: null,
      fulfillmentType: null,
    })

    const closed = (
      tcgplayerOrderId: string,
      order: Partial<importApi.ClosedOrder> = {},
    ): importApi.ClosedOrder => ({
      orderId: 1,
      tcgplayerOrderId,
      reason: 'finished',
      fulfillmentType: 'shipping',
      wasPicked: false,
      needsAttention: false,
      claimedByEmployeeId: null,
      claimedByEmployeeName: null,
      ...order,
    })

    function pendingApiImport() {
      return vi.mocked(importApi.updateOrdersFromTcgplayer).mockImplementation(async function* (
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

    it('offers Update orders as the primary action and packing-slip upload as the fallback', async () => {
      await renderImportPage()
      const primary = screen.getByRole('button', { name: /update orders/i })
      const fallbackHeading = screen.getByRole('heading', {
        name: /tcgplayer not working\?/i,
      })
      expect(primary.compareDocumentPosition(fallbackHeading)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
      expect(screen.getByLabelText(/packing slip/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^import orders$/i })).toBeInTheDocument()
    })

    it('shows API results directly under Update orders, before the packing-slip section', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      const progress = await screen.findByText(checked(2, 2))
      const primary = screen.getByRole('button', { name: /update orders/i })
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
      const progress = await screen.findByText(checked(2, 2))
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
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, status: 'inProgress', ordersProcessed: 1 }, base),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText('1 new order')).toBeInTheDocument()
      expect(screen.getByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(screen.getByText(checked(2, 2))).toBeInTheDocument()
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
      expect(importApi.importPackingSlip).not.toHaveBeenCalled()
    })

    it('shows No new orders when nothing was detected', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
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
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText('Nothing has changed.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.queryByText(/import failed/i)).not.toBeInTheDocument()
    })

    it('shows No new orders and one already-imported line when every result is already imported', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          succeededCount: 0,
          failedCount: 2,
          results: [duplicate('D-1'), duplicate('D-2')],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText(/no new orders/i)).toBeInTheDocument()
      expect(screen.getByText('2 already here')).toBeInTheDocument()
      expect(screen.queryByText('D-1')).not.toBeInTheDocument()
      expect(screen.queryByText('D-2')).not.toBeInTheDocument()
      expect(screen.queryByText(/not imported/i)).not.toBeInTheDocument()
    })

    it("collapses already-imported results into one line and still says what came in and what didn't", async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots({
          ...base,
          ordersDetected: 4,
          ordersProcessed: 4,
          failedCount: 3,
          results: [duplicate('D-1'), ...base.results, duplicate('D-2')],
        }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText('2 already here')).toBeInTheDocument()
      expect(screen.queryByText('D-1')).not.toBeInTheDocument()
      expect(screen.queryByText('D-2')).not.toBeInTheDocument()
      expect(screen.queryByText('Already imported.')).not.toBeInTheDocument()
      expect(screen.getByText('1 order not imported')).toBeInTheDocument()
      expect(screen.getByText('1 new order')).toBeInTheDocument()
      expect(screen.getByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(screen.getByText(checked(4, 4))).toBeInTheDocument()
      expect(screen.queryByText(/failed/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
    })

    it('shows no already-imported line when the API press had none', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      await screen.findByText('1 new order')
      expect(screen.queryByText(/already here/i)).not.toBeInTheDocument()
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
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, results: [duplicate('D-1'), ...base.results] }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      await screen.findByText('1 already here')
      expect(screen.queryByText(/no new orders/i)).not.toBeInTheDocument()
    })

    it('says No new orders for a packing slip whose orders are all here, and nothing about TCGplayer', async () => {
      vi.mocked(importApi.importPackingSlip).mockReturnValue(
        snapshots({ ...base, succeededCount: 0, failedCount: 1, results: [duplicate('D-1')] }),
      )
      await renderImportPage()
      await userEvent.upload(screen.getByLabelText(/packing slip/i), new File(['x'], 'x.pdf'))
      await userEvent.click(screen.getByRole('radio', { name: 'Shipping' }))
      await userEvent.click(screen.getByRole('button', { name: 'Import orders' }))
      expect(await screen.findByText('No new orders.')).toBeInTheDocument()
      expect(screen.queryByText(/nothing (has changed|was finished)/i)).not.toBeInTheDocument()
    })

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
        "Couldn't reach TCGplayer. Nothing was changed. Try again in a few minutes, or upload a packing slip below.",
      ],
      [
        'tcgplayerAccessRefused',
        "TCGplayer refused the store's connection. A manager needs to check the TCGplayer API setup. You can upload a packing slip meanwhile.",
      ],
    ] as const)(
      'shows the server message verbatim, whose packing-slip advice appears once, for %s',
      async (code, message) => {
        vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
          snapshots(attemptFailure(code, message)),
        )
        await renderImportPage()
        await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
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
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots(attemptFailure('tcgplayerResponseInvalid', detail)),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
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

    it('hides 0 of 0 orders checked when the attempt failed before detecting any orders', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots(attemptFailure('tcgplayerUnavailable', "Couldn't reach TCGplayer.")),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      await screen.findByText(/couldn't reach tcgplayer/i)
      expect(screen.queryByText(/orders checked/i)).not.toBeInTheDocument()
    })

    it('has no Retry button after an API failure; pressing Update orders again retries', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer)
        .mockReturnValueOnce(
          snapshots(attemptFailure('tcgplayerUnavailable', "Couldn't reach TCGplayer.")),
        )
        .mockReturnValueOnce(snapshots(base))
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      await screen.findByText(/couldn't reach tcgplayer/i)
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      const again = screen.getByRole('button', { name: /update orders/i })
      expect(again).toBeEnabled()
      await userEvent.click(again)
      expect(await screen.findByText(/Quantity must be positive/)).toBeInTheDocument()
      expect(importApi.updateOrdersFromTcgplayer).toHaveBeenCalledTimes(2)
      expect(importApi.importPackingSlip).not.toHaveBeenCalled()
    })

    it('shows Interrupted guidance for a lost API connection', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
        snapshots({ ...base, status: 'interrupted' }),
      )
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText(/incomplete and potentially stale/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /update orders/i })).toBeEnabled()
    })

    it('keeps running when cancellation is declined and shows Cancelled after confirmation', async () => {
      const importMock = pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      expect(await screen.findByText(checked(1, 2))).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /import orders/i })).toBeDisabled()

      await userEvent.click(screen.getByRole('button', { name: 'Cancel update' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Stop this update?')
      await userEvent.click(screen.getByRole('button', { name: 'Keep updating' }))
      expect(importMock.mock.calls[0][0]?.aborted).toBe(false)

      await userEvent.click(screen.getByRole('button', { name: 'Cancel update' }))
      await userEvent.click(screen.getByRole('button', { name: 'Stop update' }))
      expect(await screen.findByText('Update cancelled.')).toBeInTheDocument()
      expect(
        screen.getByText('1 order came in before it stopped. Press Update orders to try again.'),
      ).toBeInTheDocument()
      expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /update orders/i })).toBeEnabled()
      expect(importMock.mock.calls[0][0]?.aborted).toBe(true)
    })

    it('puts Cancel update where the Update orders button was', async () => {
      pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))
      await screen.findByText(checked(1, 2))

      expect(screen.getByRole('button', { name: 'Cancel update' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Update orders' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Import orders' })).toBeDisabled()
    })

    it('says it is asking TCGplayer until it knows how many orders there are', async () => {
      const closing = { ...base, status: 'inProgress' as const, ordersDetected: 0, results: [] }
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockImplementation(async function* () {
        yield { ...closing, ordersProcessed: 0, closed: [closed('C-1')] }
        await new Promise(() => {})
      })
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))
      expect(await screen.findByText('Asking TCGplayer for orders…')).toBeInTheDocument()
      expect(screen.queryByText(/orders checked/)).not.toBeInTheDocument()
    })

    it('still says what it took off the list when the update is cancelled', async () => {
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockImplementation(async function* (signal) {
        yield { ...importApi.emptySnapshot, closed: [closed('F-1')] }
        await new Promise<void>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
        })
      })
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Cancel update' }))
      await userEvent.click(screen.getByRole('button', { name: 'Stop update' }))
      expect(
        await screen.findByText('No orders came in. Press Update orders to try again.'),
      ).toBeInTheDocument()
      expect(screen.getByText('1 order finished on TCGplayer')).toBeInTheDocument()
    })

    describe('what it took off the list', () => {
      const nothingNew = { ...base, succeededCount: 0, failedCount: 0, results: [] }

      async function updateWith(change: Partial<importApi.ImportSnapshot>) {
        vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
          snapshots({ ...nothingNew, ...change }),
        )
        await renderImportPage()
        await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))
        await screen.findByRole('button', { name: 'Update orders' })
      }

      it('says nothing has changed when nothing has', async () => {
        await updateWith({})
        expect(screen.getByText('Nothing has changed.')).toBeInTheDocument()
        expect(
          screen.getByText('No new orders, and nothing was finished or cancelled on TCGplayer.'),
        ).toBeInTheDocument()
      })

      it('counts finished and cancelled orders apart', async () => {
        await updateWith({
          closed: [
            closed('F-1'),
            closed('F-2', { wasPicked: true }),
            closed('F-3', { needsAttention: true }),
            closed('C-1', { reason: 'cancelled' }),
          ],
        })
        expect(screen.getByText('No new orders.')).toBeInTheDocument()
        expect(screen.queryByText('Nothing has changed.')).not.toBeInTheDocument()
        expect(screen.getByText('3 orders finished on TCGplayer')).toBeInTheDocument()
        expect(screen.getByText('1 order cancelled on TCGplayer')).toBeInTheDocument()
        expect(screen.getAllByText('Taken off the list.')).toHaveLength(2)
        // Only a cancelled one leaves cards to put away.
        expect(screen.queryByText(/already picked|Review area/)).not.toBeInTheDocument()
      })

      it('says where the cards of a cancelled order that was already picked are', async () => {
        await updateWith({
          closed: [
            closed('P-1', {
              reason: 'cancelled',
              wasPicked: true,
              fulfillmentType: 'inStorePickup',
            }),
            closed('S-1', { reason: 'cancelled', wasPicked: true }),
          ],
        })
        const alert = screen.getByRole('alert')
        expect(alert).toHaveTextContent(
          'P-1 was already picked. Take it out of the pickup bin and put the cards away.',
        )
        expect(alert).toHaveTextContent(
          'S-1 was already picked. Take it out of the back and put the cards away.',
        )
      })

      it('says a cancelled order that had an issue is in the Review area', async () => {
        await updateWith({ closed: [closed('R-1', { reason: 'cancelled', needsAttention: true })] })
        expect(screen.getByRole('alert')).toHaveTextContent(
          'R-1 is in the Review area. Take it out and put the cards away.',
        )
      })

      it('names a closed order someone is still picking, and who, apart from the ones that left', async () => {
        await updateWith({
          closed: [
            closed('H-1', {
              reason: 'cancelled',
              claimedByEmployeeId: 2,
              claimedByEmployeeName: 'Sam',
            }),
            closed('H-2', { claimedByEmployeeId: 1, claimedByEmployeeName: 'Robin' }),
          ],
        })
        expect(screen.getByText('H-1 was cancelled, but Sam is picking it')).toBeInTheDocument()
        expect(
          screen.getByText('H-2 is finished on TCGplayer, but you are picking it'),
        ).toBeInTheDocument()
        expect(screen.getAllByText('It stays on the list until it is released.')).toHaveLength(2)
        expect(screen.queryByText('Taken off the list.')).not.toBeInTheDocument()
      })

      it('says when an order is open again', async () => {
        await updateWith({ reopenedCount: 1 })
        expect(screen.getByText('1 order is open again on TCGplayer')).toBeInTheDocument()
        expect(screen.queryByText('Nothing has changed.')).not.toBeInTheDocument()
      })

      it('still says it when TCGplayer failed afterwards', async () => {
        await updateWith({
          status: 'failed',
          attemptFailureCode: 'tcgplayerUnavailable',
          attemptFailureMessage: "Couldn't reach TCGplayer. Changes made before that are kept.",
          closed: [closed('F-1')],
        })
        expect(screen.getByText('1 order finished on TCGplayer')).toBeInTheDocument()
        expect(screen.queryByText('No new orders.')).not.toBeInTheDocument()
      })
    })

    it('guards navigation while an API import runs and aborts on confirmed leave', async () => {
      const importMock = pendingApiImport()
      await renderImportPage()
      await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
      await screen.findByText(checked(1, 2))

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
      expect(await screen.findByRole('button', { name: 'Update orders' })).toBeInTheDocument()
    })

    it('clears the last result when the choice changes, since it was for the old one', async () => {
      savesSettings()
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(snapshots(base))
      await openSettings()
      await userEvent.click(within(settingsDialog()).getByRole('button', { name: 'Cancel' }))
      await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))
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
      vi.mocked(importApi.updateOrdersFromTcgplayer).mockReturnValue(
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
      await userEvent.click(screen.getByRole('button', { name: 'Update orders' }))

      expect(await screen.findByText('3 new orders')).toBeInTheDocument()
      expect(screen.getByText('1 pickup, 2 shipping orders')).toBeInTheDocument()
    })
  })
})
