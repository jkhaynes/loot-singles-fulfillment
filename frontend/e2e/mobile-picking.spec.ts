import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { tapsWorkAgain } from './support/taps'

// 016-mobile-picking — the card-at-a-time view on a phone (spec US2).
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

async function claimTheOrder(page: Page) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2epickerfive')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

  await page.goto('/orders')
  await page
    .getByRole('article', { name: /E2E-ORDER-00007/i })
    .getByRole('button', { name: /claim/i })
    .click()
  await expect(page).toHaveURL(/\/orders\/\d+$/)
}

const next = (page: Page) => page.getByRole('button', { name: /^(Skip|Next|Review)$/ })
const previous = (page: Page) => page.getByRole('button', { name: 'Back', exact: true })
const recordButton = (page: Page) => page.getByRole('button', { name: /^picked|^pulled all/i })

test('picks through an order one card at a time, and never records by moving', async ({ page }) => {
  await claimTheOrder(page)

  // A phone gets the card view with no way to switch, so the order title block and its links
  // are gone and the record action is on screen without scrolling (FR-029).
  await expect(page.getByRole('heading', { name: 'First Card', level: 2 })).toBeVisible()
  await expect(page.getByText('Aaa Set')).toBeVisible()
  // Every copy of the set's cards counts: one of the first, two of the second.
  await expect(page.getByText('3 cards', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /E2E-/ })).toHaveCount(0)
  await expect(recordButton(page)).toBeInViewport()

  // ---- Moving records nothing (FR-011) ----
  await expect(recordButton(page)).toHaveAttribute('aria-pressed', 'false')
  await next(page).click()
  await expect(page.getByRole('heading', { name: 'Second Card', level: 2 })).toBeVisible()
  await previous(page).click()
  await expect(page.getByRole('heading', { name: 'First Card', level: 2 })).toBeVisible()
  await expect(recordButton(page)).toHaveAttribute('aria-pressed', 'false')

  // Quantity is loud, carries into the button label, and survives a monochrome screen.
  await next(page).click()
  await expect(page.getByText('Pull 2 copies')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pulled all 2' })).toBeVisible()
  await page.addStyleTag({ content: 'html { filter: grayscale(1) }' })
  await expect(page.getByText('Pull 2 copies')).toHaveCSS('font-weight', '800')

  // ---- Recording is explicit, and moves on to the next card (025) ----
  // First Card was skipped, yet crossing into the next box does not stop the picker (FR-019a). An
  // earlier build put a full-screen guard here, which on single-card boxes fired on nearly every
  // card.
  await recordButton(page).click()
  await expect(page.getByRole('heading', { name: 'Third Card', level: 2 })).toBeVisible()
  await expect(page.getByText(/^New set ·/)).toBeVisible()

  // ---- The one interruption: the final review (PRD §22) ----
  await next(page).click()
  await expect(page.getByText(/count the sleeve/i)).toBeVisible()
  // Two cards pulled from the quantity-2 line; First and Third were never resolved, and the
  // headline counts what is in the sleeve rather than what was ordered.
  await expect(page.getByRole('button', { name: /finish picking · 2 cards/i })).toBeVisible()
  await expect(page.getByText(/2 not looked at/i)).toBeVisible()

  // Every product is listed whatever its outcome, and any of them can be jumped back to.
  await page.getByRole('button', { name: /First Card/i }).click()
  await expect(page.getByRole('heading', { name: 'First Card', level: 2 })).toBeVisible()
  await tapsWorkAgain(page)
  await recordButton(page).click()

  // ---- Completing lets go of the order ----
  // One claim per employee is enforced server-side, so a picker who finished an order while
  // still holding it could never start another. Completing must actually release it.
  // Second Card is already picked, so the pick leads past it to Third, which is skipped.
  await expect(page.getByRole('heading', { name: 'Third Card', level: 2 })).toBeVisible()
  await next(page).click()
  await tapsWorkAgain(page)
  await expect(page.getByText(/count the sleeve/i)).toBeVisible()
  await page.getByRole('button', { name: /finish picking/i }).click()

  // 017-pick-completion-handoff: finishing used to drop the picker back on the order list with
  // nothing to show for it. It now ends on a screen that states the count and prints the label
  // (PRD §22). The claim is still released, which is what the rest of this test checks.
  //
  // Third Card was never looked at, so this ends held. This line used to expect "Pick complete",
  // which recorded a defect as the intended behaviour: a product with no outcome is unresolved
  // (016 FR-019; branch review round 3, BR-001).
  await expect(page.getByRole('heading', { name: /needs a manager/i })).toBeVisible()
  await expect(page.getByText('Third Card')).toBeVisible()
  await page.goto('/orders')

  // The order is free again: claimable, and no longer held by this picker.
  await expect(
    page.getByRole('article', { name: /E2E-ORDER-00007/i }).getByRole('button', { name: /claim/i }),
  ).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: /resume/i })).toHaveCount(0)
})

// Claims nothing and uses a different order from the test above: the suite runs in parallel, so
// two tests sharing one picker and one order would race for the claim.
test('shows the whole order, to claim or to leave, until it is yours', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2emanager')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00006' }).click()

  // Viewing is safe: the order opens without claiming, and offers no way to record.
  await expect(page.getByRole('heading', { name: 'E2E-ORDER-00006' })).toBeVisible()
  await expect(page.getByRole('article', { name: /Hare Apparent/ })).toContainText('Not picked')
  await expect(page.getByRole('article')).toHaveCount(5)
  await expect(page.getByRole('button', { name: /^picked/i })).toHaveCount(0)

  // Claim takes the dock's primary slot — full width and in reach — rather than sitting as a
  // chip in the top bar above a passive "not claimed" message.
  const claim = page.getByRole('button', { name: /^claim$/i })
  await expect(claim).toBeVisible()
  await expect(claim).toBeInViewport()
  const box = await claim.boundingBox()
  // Comfortably past the 44px minimum, and spanning the screen rather than tucked in a corner.
  expect(box!.height).toBeGreaterThanOrEqual(48)
  expect(box!.width).toBeGreaterThan(300)

  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
})
