import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { servedLine, signInAsHolder } from './support/servedOrder'
import { doubleTap, tapsWorkAgain } from './support/taps'

// 025: a pick moves the phone to the next card. What only a real browser shows: where the second
// half of a double tap lands. pick-handoff.spec.ts picks a whole order against the real server.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const ORDER = '/api/orders/999025'

/** Opens a two-card order this picker holds, and lists everything the page asks to change. */
async function openOrder(page: Page) {
  const asked: string[] = []
  let lines = [
    servedLine({ id: 1, productName: 'First Card' }),
    servedLine({ id: 2, productName: 'Last Card' }),
  ]
  const held = await signInAsHolder(page)
  await page.route(`**${ORDER}**`, (route) => {
    const path = new URL(route.request().url()).pathname
    if (path !== ORDER) {
      asked.push(path.replace(ORDER, ''))
      const picked = lines.find(({ id }) => path === `${ORDER}/lines/${id}/pick`)
      if (!picked) return route.abort()
      lines = lines.map((line) => (line === picked ? { ...line, pickOutcome: 'picked' } : line))
    }
    return route.fulfill({
      json: { ...held, orderId: 999025, tcgplayerOrderId: 'E2E-MOVEON-A1B2C', lines },
    })
  })
  await page.goto('/orders/999025')
  await expect(page.getByRole('heading', { name: 'First Card', level: 2 })).toBeVisible()
  return asked
}

for (const gap of [60, 250])
  test(`a double tap on Picked records that card only (${gap} ms apart)`, async ({ page }) => {
    const asked = await openOrder(page)
    const picked = page.getByRole('button', { name: 'Picked', exact: true })

    await doubleTap(page, (await picked.boundingBox())!, gap)
    await expect(page.getByRole('heading', { name: 'Last Card', level: 2 })).toBeVisible()
    await tapsWorkAgain(page)
    expect(asked).toEqual(['/lines/1/pick'])

    // The finish button on the review is where Picked was, and must not take the second tap.
    await doubleTap(page, (await picked.boundingBox())!, gap)
    await expect(page.getByText(/count the sleeve/i)).toBeVisible()
    await tapsWorkAgain(page)
    expect(asked).toEqual(['/lines/1/pick', '/lines/2/pick'])
    await expect(page.getByText(/count the sleeve/i)).toBeVisible()
  })
