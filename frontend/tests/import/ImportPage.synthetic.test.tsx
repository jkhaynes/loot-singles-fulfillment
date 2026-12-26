import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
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
}))

vi.mock('../../src/features/auth/authApi', async (original) => ({
  ...(await original<typeof import('../../src/features/auth/authApi')>()),
  me: vi.fn(),
}))

async function* snapshots(...items: importApi.ImportSnapshot[]) {
  for (const item of items) yield item
}

// Shaped like the Development synthetic source's result: eight orders imported through the real
// pipeline, then a second press reporting them as already imported.
const firstPress: importApi.ImportSnapshot = {
  status: 'completed',
  ordersDetected: 2,
  ordersProcessed: 2,
  succeededCount: 2,
  failedCount: 0,
  attemptFailureCode: null,
  attemptFailureMessage: null,
  operationFailureMessage: null,
  closed: [],
  reopenedCount: 0,
  results: ['SYN-0001-A1', 'SYN-0002-A1'].map((id, index) => ({
    sourceOrderIdentifier: id,
    outcome: 'succeeded',
    failureCode: null,
    failureMessage: null,
    resultingOrderId: index + 1,
    fulfillmentType: 'shipping',
  })),
}

const secondPress: importApi.ImportSnapshot = {
  ...firstPress,
  succeededCount: 0,
  failedCount: 2,
  results: firstPress.results.map((result) => ({
    ...result,
    outcome: 'rejected',
    failureCode: 'duplicateOrder',
    failureMessage: 'This order was already imported.',
    resultingOrderId: null,
    fulfillmentType: null,
  })),
}

describe('ImportPage with synthetic source results (021 FR-008)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(authApi.me).mockResolvedValue(null)
    vi.mocked(importApi.getImportSettings).mockResolvedValue({
      readyToShip: true,
      processing: false,
      received: true,
    })
  })

  it('shows synthetic results exactly like real ones, with no mock or synthetic wording', async () => {
    vi.mocked(importApi.updateOrdersFromTcgplayer)
      .mockReturnValueOnce(snapshots(firstPress))
      .mockReturnValueOnce(snapshots(secondPress))
    const router = createMemoryRouter([{ path: '/import', element: <ImportPage /> }], {
      initialEntries: ['/import'],
    })
    const { container } = render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )

    await userEvent.click(await screen.findByRole('button', { name: /update orders/i }))
    expect(await screen.findByText('2 new orders')).toBeInTheDocument()
    expect(container).not.toHaveTextContent(/mock|synthetic/i)

    await userEvent.click(screen.getByRole('button', { name: /update orders/i }))
    expect(await screen.findAllByText(/already here/i)).not.toHaveLength(0)
    expect(container).not.toHaveTextContent(/mock|synthetic/i)
  })
})
