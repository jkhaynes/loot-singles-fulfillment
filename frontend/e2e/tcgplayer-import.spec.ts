import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import path from 'node:path'

// The E2E host serves the synthetic fixtures through a stub TCGplayer handler (never the live API),
// listing the fixture orders that import cleanly: eight shipping orders in Ready To Ship, the
// in-store pickup SYN-0014 in Received, and SYN-0016 in Processing, which comes in only when a
// manager chooses Processing. SYN-0006 and SYN-0007 are left out: they are rejected, so they would
// be attempted again on every press and the second press could never read "Nothing has changed".
// Like the live search, whose filters are each partial, the stub's search would also return three
// orders that are not open (SYN-0011 Delivered, SYN-0012 Picked Up, SYN-0013 Direct) if the
// import left out the filter that excludes each one; with all three filters sent they never appear.
const syntheticOrders = [1, 2, 3, 4, 5, 8, 9, 10, 14, 16].map(
  (index) => `SYN-${String(index).padStart(4, '0')}-A1`,
)
const notOpenOrders = [11, 12, 13].map((index) => `SYN-${String(index).padStart(4, '0')}-A1`)
// The two of those the host seeds as orders that are already here, for the update to take off.
const finishedOrders = notOpenOrders.slice(0, 2)

// A single-order packing slip no other spec imports, so it can never collide as a duplicate.
const fallbackSlip = path.resolve(
  '../backend/tests/LootSingles.Fixtures/PackingSlips/multi-page-order-no-total-on-continuation-pages.pdf',
)
const fallbackSlipOrder = 'F8433182-69FC9F-7D725'

// The import writes to the one database the whole suite shares, and only once per host: a retry
// would find every order already imported and could not observe the first import again. A retry
// here would only fail confusingly, so this file never retries.
test.describe.configure({ retries: 0 })

/** An order in the list, whatever its customer is called. */
const row = (page: Page, order: string) =>
  page.getByRole('article', { name: new RegExp(`^Order .*${order}`) })

async function login(page: Page, username: string) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill(username)
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()
}

test('A manager chooses what is imported, and Update orders brings in exactly that, once', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000)

  // The choice is the store's, so it is made here rather than in a test that runs beside this one.
  const managerPage = await (await browser.newContext()).newPage()
  await login(managerPage, 'e2emanager')
  await managerPage.goto('/import')
  await managerPage.getByRole('button', { name: 'Change what gets imported' }).click()
  await managerPage.getByRole('checkbox', { name: 'Processing' }).check()
  await managerPage.getByRole('button', { name: 'Save' }).click()
  await expect(managerPage.getByText('Saved. The next update will use this.')).toBeVisible()

  await login(page, 'e2epicker')
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page).toHaveURL(/\/import$/)
  await expect(page.getByText('Ready To Ship, Processing')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change what gets imported' })).toHaveCount(0)

  // Two seeded orders are finished on TCGplayer: a shipping order that was delivered, which someone
  // has open and is still picking, and a pickup that was collected.
  const heldOrder = finishedOrders[0]
  const pickerPage = await (await browser.newContext()).newPage()
  await login(pickerPage, 'e2epickernineteen')
  await pickerPage.goto('/orders')
  await row(pickerPage, heldOrder).getByRole('link').first().click()
  await expect(pickerPage.getByRole('button', { name: /^Finish picking/ })).toBeVisible()
  await page.goto('/orders')
  for (const order of finishedOrders) {
    await expect(row(page, order)).toBeVisible()
  }
  await page.getByRole('link', { name: 'Import', exact: true }).click()

  // Progress shows mid-import, then how many of each type came in, and what left.
  await page.getByRole('button', { name: 'Update orders' }).click()
  await expect(page.getByText(/^[1-9] of 10 orders checked$/)).toBeVisible()
  await expect(page.getByText('10 new orders')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('1 pickup, 9 shipping orders')).toBeVisible()
  await expect(page.getByText('1 order finished on TCGplayer')).toBeVisible()
  await expect(page.getByText('Taken off the list.')).toBeVisible()
  await expect(
    page.getByText(`${heldOrder} is finished on TCGplayer, but E2E Picker Nineteen is picking it`),
  ).toBeVisible()
  await expect(page.getByText(/not imported/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Update orders' })).toBeEnabled()

  // Nothing new the second time. Already-imported orders collapse into one line (FR-011).
  await page.getByRole('button', { name: 'Update orders' }).click()
  await expect(page.getByText('Nothing has changed.')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('10 already here')).toBeVisible()

  // The held one stays until its picker, whose next pick is refused, lets it go.
  await pickerPage.getByRole('button', { name: 'Picked', exact: true }).click()
  await expect(pickerPage.getByRole('alert')).toContainText(
    'This order is already finished on TCGplayer.',
  )
  await pickerPage.getByRole('button', { name: 'Release order' }).click()
  await expect(pickerPage.getByText(`${heldOrder} released and taken off the list`)).toBeVisible()
  await expect(row(pickerPage, heldOrder)).toHaveCount(0)

  // The Orders list has the new orders.
  await page.getByRole('link', { name: /^orders/i }).click()
  for (const order of syntheticOrders) {
    await expect(row(page, order)).toBeVisible()
  }
  // 026: each row leads with its customer, and an order without a name with its number.
  await expect(row(page, 'SYN-0001-A1').getByRole('link').first()).toHaveText('Priya Ramanathan')
  await expect(row(page, 'SYN-0008-A1').getByRole('link').first()).toHaveText('SYN-0008-A1')
  for (const order of notOpenOrders) {
    await expect(page.getByText(order)).toHaveCount(0)
  }

  // quickstart.md §B step 4: imported orders show TCGplayer's image, "No number" and the language.
  // The fixture orders: SYN-0009 is a sealed box (no collector number), SYN-0004 a Japanese line,
  // SYN-0002 has a line of two copies (the fixtures hold no line of three).
  async function openOrder(order: string) {
    await page.goto('/orders')
    await row(page, order).getByRole('link').first().click()
    await expect(page).toHaveURL(/\/orders\/\d+$/)
    await expect(page.getByText(order, { exact: true })).toBeVisible()
  }

  // The fixture host doesn't exist, and a card image that fails to load is replaced by "No image".
  // Served here, or the check below races that failure.
  await page.route('https://img.example.test/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="63" height="88"/>',
    }),
  )
  await openOrder('SYN-0009-A1')
  const sealed = page.getByRole('article', { name: /Synthetic Booster Box/ })
  await expect(sealed.locator('img')).toHaveAttribute('src', /^https:\/\/img\.example\.test\//)
  await expect(sealed.getByText('No number')).toBeVisible()

  await openOrder('SYN-0004-A1')
  await expect(page.getByRole('article').first()).toContainText('Japanese')

  await openOrder('SYN-0002-A1')
  // Scoped to a line: the set heading's "3 cards" count carries the marker too.
  await expect(page.getByRole('article').locator('[data-emphasis="high"]').first()).toHaveText('2')

  // quickstart.md section B step 5 (T049): an API order has no stored packing slip, so the packing desk
  // says to print it from TCGplayer. SYN-0009 is the sealed box: one line of one, so one click
  // picks the whole order. Opened by number rather than Pick Next, which would take the oldest
  // Ready order, a seeded one other specs expect to find. A picker used by this file alone (e2epickersixteen) does the claim: an employee holds one active
  // claim, and e2epicker is shared with order-claiming.spec.ts. Packed in this same test so the order
  // never lingers in the packing queue other specs count.
  const deskPage = await (await browser.newContext()).newPage()
  await login(deskPage, 'e2epickersixteen')
  await deskPage.goto('/orders')
  await deskPage
    .getByRole('article', { name: /SYN-0009-A1/i })
    .getByRole('button', { name: /claim/i })
    .click()
  await expect(deskPage).toHaveURL(/\/orders\/\d+$/)
  const orderId = deskPage.url().split('/').pop()!
  const boxCard = deskPage.getByRole('article', { name: /Synthetic Booster Box/ })
  await expect(boxCard).toBeVisible()
  await boxCard.getByRole('button', { name: 'Picked' }).click()
  await expect(deskPage.getByText(/1 of 1 card pulled/)).toBeVisible()

  await deskPage.goto('/packing')
  const scanBox = deskPage.getByLabel(/scan a label/i)
  await scanBox.fill(orderId)
  await scanBox.press('Enter')
  const desk = deskPage.getByRole('region', { name: new RegExp(`Order ${orderId}`) })
  await expect(desk).toContainText('SYN-0009-A1')
  await expect(desk).toContainText(
    'No packing slip is stored for this order. Print it from TCGplayer using the order number above.',
  )
  await expect(desk.getByRole('link', { name: /print packing slip/i })).toHaveCount(0)

  await desk.getByRole('button', { name: /mark packed/i }).click()
  await expect(desk).toContainText(/already been packed/i)
})

// T047 (US3, FR-016): the E2E host's stub TCGplayer answers 503 to any request carrying this
// header, and only to that request, so the outage stays on this page and never reaches the import
// above when the two run at the same time.
test('When TCGplayer is down, Update orders says so and a packing slip uploads on the same screen', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.route('**/api/imports/tcgplayer', (route) =>
    route.continue({
      headers: { ...route.request().headers(), 'x-e2e-tcgplayer-outage': 'unavailable' },
    }),
  )
  await login(page, 'e2epicker')
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page).toHaveURL(/\/import$/)

  await page.getByRole('button', { name: 'Update orders' }).click()
  const outage = page.getByRole('alert').filter({ hasText: "Couldn't reach TCGplayer" })
  await expect(outage).toContainText(
    "Couldn't reach TCGplayer. Nothing was changed. Try again in a few minutes, or upload a packing slip below.",
    { timeout: 20_000 },
  )
  // The message already points to the packing slip, so the banner doesn't say it a second time.
  await expect(outage).not.toContainText('You can still upload a packing slip below.')

  await page.getByLabel(/packing slip/i).setInputFiles(fallbackSlip)
  await page.getByRole('radio', { name: 'In-store pickup' }).check()
  await page.getByRole('button', { name: 'Import orders', exact: true }).click()
  await expect(page.getByText('1 new order')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('1 pickup', { exact: true })).toBeVisible()
  await expect(page.getByText("Couldn't reach TCGplayer")).toHaveCount(0)

  // It has the type chosen for the upload, in the list and while it is picked.
  await page.getByRole('link', { name: /^orders/i }).click()
  await expect(page.getByRole('article', { name: fallbackSlipOrder })).toContainText(
    'In-store pickup',
  )
  await page.getByRole('link', { name: fallbackSlipOrder, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: fallbackSlipOrder })).toBeVisible()
  await expect(page.getByText('In-store pickup', { exact: true })).toBeVisible()
})

// T016 (022 US2): the same per-request header, with the value that makes the E2E host's stand-in
// gateway answer 503 tcgplayer_auth_refused. The manager message appears, not the outage one.
test("When the gateway's TCGplayer credentials are refused, Update orders says so and packing slips still upload", async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.route('**/api/imports/tcgplayer', (route) =>
    route.continue({
      headers: { ...route.request().headers(), 'x-e2e-tcgplayer-outage': 'gateway-auth-refused' },
    }),
  )
  await login(page, 'e2epicker')
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await expect(page).toHaveURL(/\/import$/)

  await page.getByRole('button', { name: 'Update orders' }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: "TCGplayer refused the store's connection" }),
  ).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Couldn't reach TCGplayer")).toHaveCount(0)

  // Packing-slip upload is still offered on the same screen.
  await expect(page.getByLabel(/packing slip/i)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import orders', exact: true })).toBeVisible()
})
