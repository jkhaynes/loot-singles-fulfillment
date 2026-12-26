import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onePixelPng } from './support/fixtureImages'

// 024: a card's image, larger. What only a real browser shows: Back, touch, and what a second tap
// lands on. The order is served by the test, so nothing is claimed and no other spec's order is
// touched.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const line = (id: number, productName: string) => ({
  id,
  productName,
  productLine: 'Pokemon',
  set: 'Viewer Set',
  collectorNumber: `#00${id}`,
  rarity: null,
  variant: null,
  condition: 'Near Mint',
  language: 'English',
  quantity: 1,
  imageUrl: `https://tcgplayer-cdn.tcgplayer.com/product/99100${id}_75w.jpg`,
  pickOutcome: null,
  currentIssue: null,
})

/** Opens an order this picker holds, and counts every outcome the page tries to record. */
async function openOrder(page: Page) {
  const recorded: string[] = []
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2epickerseven')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()

  const me = (await (await page.request.get('/api/auth/me')).json()) as { employeeId: number }
  await page.route('https://tcgplayer-cdn.tcgplayer.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: onePixelPng }),
  )
  await page.route('**/api/orders/999024**', (route) => {
    if (route.request().method() !== 'GET') {
      recorded.push(route.request().url())
      return route.abort()
    }
    return route.fulfill({
      json: {
        orderId: 999024,
        tcgplayerOrderId: 'E2E-VIEWER-A1B2C',
        status: 'inProgress',
        fulfillmentType: 'shipping',
        orderedAt: null,
        closeReason: null,
        claimedByEmployeeId: me.employeeId,
        claimedByEmployeeName: 'E2E Picker Seven',
        lines: [line(1, 'First Viewer Card'), line(2, 'Second Viewer Card')],
      },
    })
  })
  await page.goto('/orders/999024')
  await expect(image(page)).toBeVisible()
  return recorded
}

const image = (page: Page, name = 'First Viewer Card') =>
  page.getByRole('button', { name: `See ${name} larger` })
const viewer = (page: Page) => page.getByRole('dialog', { name: /Viewer Card/ })

async function openViewer(page: Page) {
  await image(page).tap()
  await expect(viewer(page)).toBeVisible()
}

type Point = [x: number, y: number]

/** Moves fingers at a person's speed. `at` gives where each one is, from 0 (down) to 1 (lifted). */
async function touch(page: Page, at: (progress: number) => Point[]) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  const steps = 8
  await send('touchStart', at(0))
  for (let step = 1; step <= steps; step++) {
    await send('touchMove', at(step / steps))
    await page.waitForTimeout(20)
  }
  await send('touchEnd', [])
  await session.detach()
}

test('fills the phone with the card, and Back returns to the same one', async ({ page }) => {
  await openOrder(page)
  const url = page.url()
  await openViewer(page)

  const card = await viewer(page).getByRole('img', { name: 'First Viewer Card' }).boundingBox()
  expect(card!.width).toBeGreaterThan(360)
  await expect(viewer(page).getByText('Tap anywhere to close')).toBeInViewport({ ratio: 1 })

  await page.goBack()
  await expect(viewer(page)).toHaveCount(0)
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('heading', { name: 'First Viewer Card' })).toBeVisible()
})

test('stays open through a refresh, then closes onto the order', async ({ page }) => {
  await openOrder(page)
  await openViewer(page)

  await page.reload()
  await expect(viewer(page)).toBeVisible()
  await page.touchscreen.tap(200, 400)
  await expect(viewer(page)).toHaveCount(0)
  await expect(image(page)).toBeVisible()
})

for (const gap of [60, 250])
  test(`a double tap over Picked records nothing (${gap} ms apart)`, async ({ page }) => {
    const recorded = await openOrder(page)
    const picked = page.getByRole('button', { name: 'Picked', exact: true })
    const box = (await picked.boundingBox())!
    await openViewer(page)

    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(gap)
    await page.touchscreen.tap(x, y)

    await expect(viewer(page)).toHaveCount(0)
    await page.waitForTimeout(500)
    expect(recorded).toEqual([])
    await expect(page.getByRole('heading', { name: 'First Viewer Card' })).toBeVisible()
  })

test('a swipe that starts on the image still moves to the next card', async ({ page }) => {
  await openOrder(page)

  await touch(page, (progress) => [[280 - 160 * progress, 350]])

  await expect(page.getByRole('heading', { name: 'Second Viewer Card' })).toBeVisible()
  await expect(viewer(page)).toHaveCount(0)
})

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false })

  test('Esc and a click anywhere close it, and the list stays where it was', async ({ page }) => {
    await openOrder(page)
    await page.setViewportSize({ width: 1280, height: 300 })
    await image(page, 'Second Viewer Card').scrollIntoViewIfNeeded()
    const scrolled = await page.evaluate(() => window.scrollY)
    expect(scrolled).toBeGreaterThan(0)

    await image(page, 'Second Viewer Card').click()
    await expect(viewer(page).getByText('Click anywhere to close')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(viewer(page)).toHaveCount(0)

    await image(page, 'Second Viewer Card').click()
    await page.mouse.move(100, 150)
    await page.mouse.wheel(0, -500)
    await page.mouse.click(100, 150)
    await expect(viewer(page)).toHaveCount(0)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
  })
})
