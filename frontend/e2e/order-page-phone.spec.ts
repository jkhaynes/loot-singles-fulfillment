import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// 023 review round 1: the order page's top and bottom bars on a phone. The order itself is served
// by the test, so nothing is claimed and no other spec's order is touched.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const PICKER = 'e2epickerseven'

const line = (productName: string, pickOutcome: 'picked' | null = null) => ({
  id: productName.length,
  productName,
  productLine: 'Pokemon',
  set: 'Phone Set',
  collectorNumber: '#001',
  rarity: null,
  variant: null,
  condition: 'Near Mint',
  language: 'English',
  quantity: 1,
  imageUrl: null,
  pickOutcome,
  currentIssue: null,
})

async function openOrder(page: Page, order: Record<string, unknown>, isMine: boolean) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill(PICKER)
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

  const me = (await (await page.request.get('/api/auth/me')).json()) as { employeeId: number }
  await page.route('**/api/orders/999001', (route) =>
    route.fulfill({
      json: {
        orderId: 999001,
        tcgplayerOrderId: 'E2E-PHONE-A1B2C',
        status: 'inProgress',
        fulfillmentType: 'shipping',
        orderedAt: null,
        closeReason: null,
        claimedByEmployeeId: isMine ? me.employeeId : null,
        claimedByEmployeeName: isMine ? 'E2E Picker Seven' : null,
        lines: [line('First Phone Card'), line('Second Phone Card')],
        ...order,
      },
    }),
  )
  await page.goto('/orders/999001')
}

for (const width of [320, 390])
  for (const fulfillmentType of ['shipping', 'inStorePickup'])
    for (const hasLabel of [false, true])
      test(`the picking bar shows the whole order code at ${width}px: ${fulfillmentType}${hasLabel ? ', with a label to print' : ''}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 })
        await openOrder(
          page,
          hasLabel
            ? { fulfillmentType, lines: [line('First Phone Card', 'picked')] }
            : { fulfillmentType },
          true,
        )

        const code = page.getByText('A1B2C', { exact: true })
        await expect(code).toBeVisible()
        await expect(page.getByRole('button', { name: 'Print label' })).toHaveCount(
          hasLabel ? 1 : 0,
        )
        expect(await code.evaluate((span) => span.scrollWidth - span.clientWidth)).toBe(0)

        // One line of text in every button, and nothing past the edge of the screen.
        const bar = page.locator('.appbar')
        for (const button of await bar.locator('.btn').all())
          expect((await button.boundingBox())!.height).toBeLessThanOrEqual(40)
        expect(await bar.evaluate((div) => div.scrollWidth - div.clientWidth)).toBe(0)
      })

for (const [name, order, isMine, button] of [
  ['an order nobody holds', { status: 'ready' }, false, 'Claim'],
  ['an order cancelled on TCGplayer', { closeReason: 'cancelled' }, true, 'Release order'],
] as const)
  test(`the main button of ${name} sits at the bottom of the screen`, async ({ page }) => {
    await openOrder(page, order, isMine)
    await expect(page.getByRole('button', { name: button })).toBeVisible()
    await expectDockAtBottom(page)
  })

async function expectDockAtBottom(page: Page) {
  const dock = (await page.locator('.dock').boundingBox())!
  // The page keeps its own padding below the bar, as in the prototype.
  expect(844 - (dock.y + dock.height)).toBeLessThanOrEqual(24)
}
