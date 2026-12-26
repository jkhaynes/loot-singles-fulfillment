import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { serveFixtureImages } from './support/fixtureImages'

// 015-pick-completion T046: the full picking loop end to end (SC-001, SC-007, SC-008).

async function newLoggedInPage(
  browser: Browser,
  username: string,
  viewport?: { width: number; height: number },
): Promise<Page> {
  const context = await browser.newContext(viewport ? { viewport } : undefined)
  await serveFixtureImages(context)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByLabel(/username/i).fill(username)
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()
  return page
}

async function claimOrder(page: Page, tcgplayerOrderId: string) {
  await page.goto('/orders')
  await page
    .getByRole('article', { name: new RegExp(tcgplayerOrderId, 'i') })
    .getByRole('button', { name: /claim/i })
    .click()
  await expect(page).toHaveURL(/\/orders\/\d+$/)
}

function lineCard(page: Page, productName: string) {
  return page.getByRole('article', { name: new RegExp(`Product ${productName}`, 'i') })
}

test('confirming every line takes an order to Picked without a separate complete step', async ({
  browser,
}) => {
  const page = await newLoggedInPage(browser, 'e2epickerthree')

  await claimOrder(page, 'E2E-ORDER-00004')
  await expect(page.getByText(/0 of 3 cards pulled/)).toBeVisible()

  // The card image is resolved when the order opens and must survive recording an outcome
  // (015 T060, branch review BR-003) — the write response deliberately carries no image URL.
  const charizardImage = lineCard(page, 'Charizard').getByRole('img', { name: /Charizard/i })
  const imageSource = await charizardImage.getAttribute('src')
  expect(imageSource).toBeTruthy()

  await lineCard(page, 'Charizard').getByRole('button', { name: 'Pulled all 2' }).click()
  await expect(charizardImage).toHaveAttribute('src', imageSource!)
  await expect(page.getByText(/2 of 3 cards pulled/)).toBeVisible()

  await lineCard(page, 'Blastoise').getByRole('button', { name: 'Picked' }).click()
  await expect(page.getByText(/3 of 3 cards pulled/)).toBeVisible()

  // Your own order shows no status line (023), so the list says what it became.
  await page.goto('/orders')
  await expect(page.getByRole('article', { name: /E2E-ORDER-00004/ })).toContainText('Picked')

  await page.goto('/')
  // At least this test's own order: the count is shared, and other workers pick and pack their
  // own orders throughout the run (the same reasoning as packing-desk.spec.ts).
  const waitingToBePacked = page.getByRole('link', { name: /^waiting to be packed/i })
  await expect
    .poll(async () => {
      const text = await waitingToBePacked.innerText()
      return Number(/\d+/.exec(text)?.[0] ?? 0)
    })
    .toBeGreaterThanOrEqual(1)
})

test('a reported issue survives release and re-claim, then resolves to Picked', async ({
  browser,
}) => {
  // Was a 375px viewport, asserting SC-008's "identical controls on mobile". 016-mobile-picking
  // forces a phone to the card-at-a-time view and a desktop to the whole order, with no way to
  // switch, so the controls are deliberately NOT identical any more — SC-008's mobile claim is
  // superseded by that Product Owner decision. Picking on a phone is covered end to end by
  // mobile-picking.spec.ts with the controls it actually has; this test keeps the release and
  // re-claim flow it was written for, on the view that still offers those controls.
  const page = await newLoggedInPage(browser, 'e2epickerfour')

  await claimOrder(page, 'E2E-ORDER-00005')
  const orderUrl = page.url()

  await lineCard(page, 'Venusaur').getByRole('button', { name: 'Report issue' }).click()
  await lineCard(page, 'Venusaur').getByLabel('Issue type').selectOption('cardNotFound')
  await lineCard(page, 'Venusaur').getByLabel('Note (optional)').fill('Not in the bin')
  await lineCard(page, 'Venusaur').getByRole('button', { name: 'Submit Issue' }).click()

  await expect(lineCard(page, 'Venusaur')).toContainText('Card Not Found')
  await expect(lineCard(page, 'Venusaur')).toContainText('Not in the bin')

  await lineCard(page, 'Mewtwo').getByRole('button', { name: 'Picked' }).click()
  await expect(page.getByText(/1 of 2 cards pulled/)).toBeVisible()

  // Home says what is wrong with the oldest flagged order, and leads to all of them.
  await page.goto('/')
  const needsAttention = page.getByRole('link', { name: /^needs attention/i })
  await expect(needsAttention).toContainText(/E2E-ORDER-\d+ · .+: .+/)
  await needsAttention.click()
  await expect(page.getByRole('article', { name: /E2E-ORDER-00005/ })).toContainText(
    'Needs Attention',
  )

  // Released, it stays Needs Attention rather than looking like fresh work.
  await page.goto(orderUrl)
  const releaseButton = page.getByRole('button', { name: /^release$/i })
  await expect(releaseButton).toBeVisible()
  const [releaseResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/release')),
    releaseButton.click(),
  ])
  expect(releaseResponse.status()).toBe(200)
  // Releasing returns the picker straight to the order list (PO decision 2026-09-19).
  await expect(page).toHaveURL(/\/orders$/)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('article', { name: /E2E-ORDER-00005/i })).toContainText(
    'Needs Attention',
  )

  // Re-claimed and resolved, it reaches Picked with no special-case action. The reported row's
  // action is Resolved: 018 took Picked off a reported row, where it replaced the report with no
  // hint that it would (018 FR-024).
  await claimOrder(page, 'E2E-ORDER-00005')
  await expect(lineCard(page, 'Venusaur')).toContainText('Card Not Found')
  await lineCard(page, 'Venusaur').getByRole('button', { name: 'Resolved' }).click()
  await expect(page.getByText(/2 of 2 cards pulled/)).toBeVisible()
  await page.goto('/orders')
  await expect(page.getByRole('article', { name: /E2E-ORDER-00005/ })).toContainText('Picked')
})
