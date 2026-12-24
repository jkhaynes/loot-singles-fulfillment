import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// 023 ticket 06, on a computer: a person picking pickups is given pickups, the longest-waiting
// first, until there are none left. Shipping orders are ready the whole time.
const ranOut = (page: Page) => page.getByText('That was the last pickup.')
const nextPickup = (page: Page) => page.getByRole('button', { name: 'Next pickup' })

async function finish(page: Page) {
  await page.getByRole('button', { name: /finish picking/i }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^pick /i })).toBeVisible()
}

test('picks pickups on a computer until they run out', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2epickereighteen')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

  await page.goto('/orders')
  await page
    .getByRole('article', { name: /E2E-PICKUP-00001/ })
    .getByRole('button', { name: /claim/i })
    .click()
  await page.getByRole('button', { name: 'Pulled all 2' }).click()
  await expect(page.getByText(/2 of 2 cards pulled/)).toBeVisible()
  await finish(page)

  await expect(page.getByRole('heading', { name: 'Pick complete' })).toBeVisible()
  await expect(page.getByTestId('destination')).toContainText('Pickup bin')
  const mark = page.getByLabel('Order label').getByText('PICKUP', { exact: true })
  await expect(mark).toBeVisible()
  // White on black. Browsers leave backgrounds off paper unless told not to, which would print
  // white on white.
  await expect(mark).toHaveCSS('print-color-adjust', 'exact')

  await nextPickup(page).click()
  await expect(page.getByRole('heading', { name: 'E2E-PICKUP-00002' })).toBeVisible()
  await page.getByRole('button', { name: 'Picked', exact: true }).click()
  await expect(page.getByText(/1 of 1 card pulled/)).toBeVisible()
  await finish(page)

  // tcgplayer-import.spec.ts brings in pickups of its own at any moment. Whichever are here come
  // next: report an issue on each, which takes it out of the queue, until none are left.
  await expect(nextPickup(page).or(ranOut(page))).toBeVisible()
  await page.waitForLoadState('networkidle')
  while (await nextPickup(page).isVisible()) {
    await nextPickup(page).click()
    await expect(page.getByRole('article').first().or(ranOut(page))).toBeVisible()
    if (await ranOut(page).isVisible()) break
    await expect(page.getByText('In-store pickup')).toBeVisible()
    const line = page.getByRole('article').first()
    await line.getByRole('button', { name: /report issue/i }).click()
    await line.getByLabel('Issue type').selectOption('cardNotFound')
    await line.getByRole('button', { name: /submit issue/i }).click()
    await expect(line.getByRole('button', { name: 'Edit report' })).toBeVisible()
    await finish(page)
    await page.waitForLoadState('networkidle')
  }

  await expect(ranOut(page)).toBeVisible()
  await expect(page.getByText(/shipping orders? (is|are) ready to pick\./)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pick a shipping order' })).toBeEnabled()

  // A finished pickup never reaches packing: it isn't waiting there, and scanning it says so.
  await page.goto('/packing')
  const scan = page.getByLabel(/scan a label/i)
  await scan.fill('E2E-PICKUP-00001')
  await scan.press('Enter')
  const order = page.getByRole('region', { name: /^Order \d+$/ })
  await expect(order).toContainText('It goes in the pickup bin on the front desk.')
  await expect(order.getByRole('button', { name: /mark packed/i })).toHaveCount(0)
  const waiting = page.getByRole('region', { name: 'Waiting to be packed' })
  await expect(waiting.getByRole('heading')).toContainText('·')
  await expect(waiting).not.toContainText('E2E-PICKUP-00001')
})
