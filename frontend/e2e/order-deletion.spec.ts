import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

// Only the E2E-DELETE orders are ever ticked: "select every order" would take the orders of the
// specs running at the same time.

async function newLoggedInPage(
  browser: Browser,
  username: string,
  viewport = { width: 1280, height: 800 },
): Promise<Page> {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByLabel(/username/i).fill(username)
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()
  return page
}

const row = (page: Page, order: string) => page.getByRole('article', { name: `Order ${order}` })

test('a manager deletes several orders at once, one of them while it is being picked', async ({
  browser,
}) => {
  const picker = await newLoggedInPage(browser, 'e2epickerseventeen')
  await picker.goto('/orders')
  await expect(row(picker, 'E2E-DELETE-00002')).toBeVisible()
  // Nothing to delete with for a picker.
  await expect(picker.getByRole('checkbox')).toHaveCount(0)
  await picker.getByRole('link', { name: 'E2E-DELETE-00002' }).click()
  await expect(picker.getByRole('heading', { name: 'E2E-DELETE-00002' })).toBeVisible()

  const manager = await newLoggedInPage(browser, 'e2emanager')
  await manager.goto('/orders')
  await manager.getByRole('checkbox', { name: 'Select E2E-DELETE-00001' }).check()
  await manager.getByRole('checkbox', { name: 'Select E2E-DELETE-00002' }).check()
  await expect(manager.getByText('2 selected')).toBeVisible()
  await manager.getByRole('button', { name: 'Delete', exact: true }).click()

  const dialog = manager.getByRole('alertdialog')
  await expect(dialog).toContainText('Delete 2 orders?')
  await expect(dialog).toContainText('1 order is being picked right now by E2E Picker Seventeen.')
  await expect(dialog.getByRole('button', { name: 'Delete orders' })).toBeDisabled()
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Delete orders' }).click()

  await expect(manager.getByText('2 orders deleted')).toBeVisible()
  await expect(row(manager, 'E2E-DELETE-00001')).toHaveCount(0)
  await expect(row(manager, 'E2E-DELETE-00002')).toHaveCount(0)

  // The picker finds out on their next action, and is free to pick something else.
  await picker.getByRole('button', { name: 'Release' }).click()
  await expect(picker.getByText('This order no longer exists.')).toBeVisible()
  await picker.getByRole('link', { name: 'See orders' }).click()
  await picker.getByRole('button', { name: 'Claim E2E-DELETE-00004' }).click()
  await expect(picker.getByRole('heading', { name: 'E2E-DELETE-00004' })).toBeVisible()
})

test('a manager on a phone deletes an order from its own page', async ({ browser }) => {
  const manager = await newLoggedInPage(browser, 'e2emanager', { width: 390, height: 844 })
  await manager.goto('/orders')
  await expect(manager.getByRole('checkbox')).toHaveCount(0)
  await manager.getByRole('link', { name: 'E2E-DELETE-00003' }).click()
  await manager.getByRole('button', { name: 'Delete order' }).click()

  const dialog = manager.getByRole('alertdialog')
  await expect(dialog).toContainText('Delete order E2E-DELETE-00003?')
  await dialog.getByRole('button', { name: 'Delete order' }).click()

  await expect(manager).toHaveURL(/\/orders$/)
  await expect(manager.getByText('1 order deleted')).toBeVisible()
  await expect(row(manager, 'E2E-DELETE-00003')).toHaveCount(0)
})
