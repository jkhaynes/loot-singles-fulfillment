import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { servedLine, signInAsHolder } from './support/servedOrder'

// 023 review round 1: the order page's top and bottom on a phone. The order itself is served
// by the test, so nothing is claimed and no other spec's order is touched.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const line = (productName: string) => servedLine({ id: productName.length, productName })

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

const LONG_NAME = 'Bartholomew Featherstonehaugh-Cholmondeley'
const LONG_NUMBER = 'F8433182-7B9B3B-BC75E'

for (const width of [320, 375, 390])
  for (const customerName of [LONG_NAME, null])
    test(`the top line shows all of ${customerName ? 'a long name' : 'the number'} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await openOrder(page, { customerName, tcgplayerOrderId: LONG_NUMBER }, true)

      const top = page.locator('header')
      await expect(top.getByRole('listitem')).toHaveCount(2)
      const parts = [
        top.getByRole('link', { name: 'Home' }),
        top.getByText(customerName ?? LONG_NUMBER, { exact: true }),
        top.getByText('0 of 2 cards pulled'),
        top.getByRole('button', { name: 'Order details' }),
        ...(await top.getByRole('listitem').all()),
      ]
      expect(parts).toHaveLength(6)
      for (const part of parts) {
        await expect(part).toBeInViewport({ ratio: 1 })
        expect(await part.evaluate((e) => e.scrollWidth <= e.clientWidth || !e.clientWidth)).toBe(
          true,
        )
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)

      // The panel behind "⋯" has the rest.
      await top.getByRole('button', { name: 'Order details' }).click()
      const panel = page.getByRole('dialog', { name: customerName ?? 'Order details' })
      await expect(panel.getByText(LONG_NUMBER)).toBeInViewport({ ratio: 1 })
      await expect(panel.getByRole('button', { name: 'Release order' })).toBeInViewport({
        ratio: 1,
      })
      await panel.getByRole('button', { name: 'Close' }).click()
      await expect(panel).toBeHidden()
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
