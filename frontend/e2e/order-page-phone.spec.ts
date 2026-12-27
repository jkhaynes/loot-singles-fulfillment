import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { servedLine, signInAsHolder } from './support/servedOrder'

// 023 review round 1: the order page's top and bottom bars on a phone. The order itself is served
// by the test, so nothing is claimed and no other spec's order is touched.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const line = (productName: string, pickOutcome: 'picked' | null = null) =>
  servedLine({ id: productName.length, productName, pickOutcome })

async function openOrder(page: Page, order: Record<string, unknown>, isMine: boolean) {
  const held = await signInAsHolder(page)
  await page.route('**/api/orders/999001', (route) =>
    route.fulfill({
      json: {
        ...held,
        ...(isMine ? {} : { claimedByEmployeeId: null, claimedByEmployeeName: null }),
        orderId: 999001,
        tcgplayerOrderId: 'E2E-PHONE-A1B2C',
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
      test(`the picking page shows the whole name and number at ${width}px: ${fulfillmentType}${hasLabel ? ', with a label to print' : ''}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 })
        await openOrder(
          page,
          {
            fulfillmentType,
            customerName: 'Bartholomew Featherstonehaugh-Cholmondeley',
            ...(hasLabel && { lines: [line('First Phone Card', 'picked')] }),
          },
          true,
        )

        // 026: under the bar, in place of the short code that was in it.
        const name = page.getByText('Bartholomew Featherstonehaugh-Cholmondeley')
        const number = page.getByText('E2E-PHONE-A1B2C', { exact: true })
        await expect(name).toBeVisible()
        await expect(number).toBeVisible()
        await expect(page.getByRole('button', { name: 'Print label' })).toHaveCount(
          hasLabel ? 1 : 0,
        )
        for (const text of [name, number]) {
          const box = (await text.boundingBox())!
          expect(box.x).toBeGreaterThanOrEqual(0)
          expect(box.x + box.width).toBeLessThanOrEqual(width)
        }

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
