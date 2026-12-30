import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// An order served by the test itself, so nothing is claimed and no other spec's order is touched.

interface ServedLine {
  id: number
  productName: string
  imageUrl?: string
  pickOutcome?: 'picked' | null
  quantity?: number
  variant?: string
  set?: string
  collectorNumber?: string
  condition?: string
  language?: string
}

export const servedLine = (line: ServedLine) => ({
  productLine: 'Pokemon',
  set: 'Served Set',
  collectorNumber: `#00${line.id}`,
  rarity: null,
  variant: null,
  condition: 'Near Mint',
  language: 'English',
  quantity: 1,
  imageUrl: null,
  pickOutcome: null,
  currentIssue: null,
  ...line,
})

/** Signs in the picker who holds served orders, and answers with the order's unchanging parts. */
export async function signInAsHolder(page: Page) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2epickerseven')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

  const me = (await (await page.request.get('/api/auth/me')).json()) as { employeeId: number }
  return {
    status: 'inProgress',
    fulfillmentType: 'shipping',
    orderedAt: null,
    closeReason: null,
    claimedByEmployeeId: me.employeeId,
    claimedByEmployeeName: 'E2E Picker Seven',
  }
}
