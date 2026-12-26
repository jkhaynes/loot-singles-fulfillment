import { test, expect } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('login screen has no horizontal scroll on a mobile viewport', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()

  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(hasHorizontalScroll).toBe(false)
})

test('dashboard has no horizontal scroll on a mobile viewport', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2emanager')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('link', { name: /^waiting to be packed/i })).toBeVisible()

  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(hasHorizontalScroll).toBe(false)
})

async function hasHorizontalScroll(page: import('@playwright/test').Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
}

async function openFirstOrder(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2emanager')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()
}

// 023: one card at a time is for picking (mobile-picking.spec.ts). An order nobody holds is shown
// whole on a phone too, as a list to read before claiming it.
test('an unclaimed order shows every product on a mobile viewport, without horizontal scroll', async ({
  page,
}) => {
  await openFirstOrder(page)

  await expect(page.getByRole('article')).toHaveCount(4)
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeVisible()
  expect(await hasHorizontalScroll(page)).toBe(false)
})

test.describe('on a desktop viewport', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false })

  test('order detail shows the whole order, and offers no card view', async ({ page }) => {
    await openFirstOrder(page)

    // Seated at a bench, the whole order is the more useful shape (PRD §8).
    await expect(page.getByRole('article')).toHaveCount(4)
    await expect(page.getByRole('article', { name: /Pikachu/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /one card at a time/i })).toHaveCount(0)
  })
})

// 023-order-types ticket 1: nothing runs off the side of any page.
for (const width of [320, 390, 1280]) {
  test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.getByLabel(/username/i).fill('e2emanager')
    await page.getByLabel(/pin/i).fill('1234')
    await page.getByRole('button', { name: /log in/i }).click()
    await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

    for (const [path, title] of [
      ['/', /^home$|, E2E$/i],
      ['/orders', 'Orders'],
      ['/import', 'Import'],
      ['/packing', 'Packing'],
      ['/admin', 'Manage Employees'],
      ['/more', 'More'],
    ] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await expect(page.getByText(/^Loading/)).toHaveCount(0)
      expect(await hasHorizontalScroll(page), path).toBe(false)
    }

    await page.goto('/')
    await page.getByRole('link', { name: /^orders/i }).click()
    await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()
    await expect(page.getByRole('article').first()).toBeVisible()
    expect(await hasHorizontalScroll(page), 'an open order').toBe(false)
  })
}
