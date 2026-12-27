import { expect, test } from '@playwright/test'

// 023: the list stays usable on a day with far more orders than fit a screen. The orders are
// made up here rather than seeded, so other specs' lists don't grow by 140.
const orders = Array.from({ length: 140 }, (_, i) => ({
  orderId: 1000 + i,
  tcgplayerOrderId: i === 3 ? 'SYN-0003-A1-WITH-A-VERY-LONG-ORDER-NUMBER' : `SYN-${1000 + i}-A1`,
  // 026: the first has a name far too long for one line, and the rest have none.
  customerName:
    i === 0 ? 'Bartholomew Featherstonehaugh-Cholmondeley de la Fuente y Velasco' : null,
  status: i === 1 ? 'needsAttention' : 'ready',
  fulfillmentType: i % 3 ? 'shipping' : 'inStorePickup',
  cardCount: i + 1,
  orderedAt: '2026-12-20T15:00:00Z',
  claimedByEmployeeId: i === 1 ? 999 : null,
  claimedByEmployeeName: i === 1 ? 'Bartholomew Featherstonehaugh-Cholmondeley' : null,
}))

for (const width of [320, 390, 1280]) {
  test(`a long list keeps its tabs and filter in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/')
    await page.getByLabel(/username/i).fill('e2epicker')
    await page.getByLabel(/pin/i).fill('1234')
    await page.getByRole('button', { name: /log in/i }).click()
    await expect(page.getByRole('button', { name: /log in/i })).toHaveCount(0)
    await page.route('**/api/orders', (route) => route.fulfill({ json: orders }))
    await page.goto('/orders')
    await expect(page.getByRole('article')).toHaveCount(140)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)

    const named = page.getByRole('article').first()
    const name = named.getByRole('link', { name: orders[0].customerName!, exact: true })
    const number = named.getByText('SYN-1000-A1', { exact: true })
    const nameBox = (await name.boundingBox())!
    const numberBox = (await number.boundingBox())!
    expect(numberBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1)
    expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(width)
    await expect(
      page.getByRole('article').nth(2).getByText('SYN-1002-A1', { exact: true }),
    ).toHaveCount(1)

    await page.getByRole('article').last().scrollIntoViewIfNeeded()
    await expect(page.getByRole('article').first()).not.toBeInViewport()
    if (width < 700) {
      await expect(page.getByRole('heading', { name: 'Orders' })).toBeInViewport()
    }
    await expect(page.getByRole('tab', { name: /shipping/i })).toBeInViewport()
    await expect(page.getByRole('button', { name: /^any status/i })).toBeInViewport()

    if (width < 700) await page.getByRole('button', { name: /^any status/i }).click()
    await page.getByRole('button', { name: /^needs attention/i }).click()
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByRole('article')).toBeInViewport()
  })
}
