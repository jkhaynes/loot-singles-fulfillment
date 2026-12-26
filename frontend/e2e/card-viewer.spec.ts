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
    const isNewFinger = at(step / steps).length > at((step - 1) / steps).length
    await send(isNewFinger ? 'touchStart' : 'touchMove', at(step / steps))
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

const cardBox = async (page: Page) =>
  (await viewer(page).getByRole('img', { name: 'First Viewer Card' }).boundingBox())!

/** Two fingers moving apart around a point near the bottom of the card, where the small print is. */
const pinchOut = (page: Page) =>
  touch(page, (progress) => [
    [180 - 100 * progress, 600],
    [210 + 100 * progress, 600],
  ])

test('pinching zooms to three times at most, and a drag then moves the card', async ({ page }) => {
  await openOrder(page)
  await openViewer(page)
  const before = await cardBox(page)

  await pinchOut(page)
  const zoomed = await cardBox(page)
  expect(zoomed.width / before.width).toBeCloseTo(3, 1)
  // What was between the fingers still is.
  const share = (box: typeof before) => (600 - box.y) / box.height
  expect(share(zoomed)).toBeCloseTo(share(before), 1)
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)

  await touch(page, (progress) => [[200, 300 + 150 * progress]])
  const dragged = await cardBox(page)
  expect(dragged.y - zoomed.y).toBeCloseTo(150, 0)

  // Far past its edge, it stops there.
  for (let i = 0; i < 3; i++) await touch(page, (progress) => [[20 + 350 * progress, 400]])
  expect((await cardBox(page)).x).toBeCloseTo(0, 0)

  await page.setViewportSize({ width: 844, height: 390 })
  // The page hears of the turn a moment later, and then pulls the card back over the middle.
  await expect.poll(async () => (await cardBox(page)).x).toBeLessThan(422)
  const turned = await cardBox(page)
  expect(turned.x + turned.width).toBeGreaterThan(422)
  await page.setViewportSize({ width: 390, height: 844 })

  await expect(viewer(page)).toBeVisible()
  await page.touchscreen.tap(200, 400)
  await expect(viewer(page)).toHaveCount(0)

  await page.waitForTimeout(450)
  await openViewer(page)
  expect((await cardBox(page)).width).toBeCloseTo(before.width, 0)
})

test('a swipe down closes it, and the next tap works', async ({ page }) => {
  const recorded = await openOrder(page)
  await openViewer(page)

  await touch(page, (progress) => [[200, 300 + 200 * progress]])
  await expect(viewer(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'First Viewer Card' })).toBeVisible()

  await page.waitForTimeout(450)
  await openViewer(page)
  expect(recorded).toEqual([])
})

test('a short swipe down, or one to the side, springs back', async ({ page }) => {
  await openOrder(page)
  await openViewer(page)
  const before = await cardBox(page)

  await touch(page, (progress) => [[200, 300 + 60 * progress]])
  expect(await cardBox(page)).toEqual(before)
  await touch(page, (progress) => [[300 - 200 * progress, 300]])
  expect(await cardBox(page)).toEqual(before)

  await page.waitForTimeout(500)
  await expect(viewer(page)).toBeVisible()
  // Straight after a flick, when a browser still scrolling would ignore the tap.
  await touch(page, (progress) => [[200, 300 + 60 * progress]])
  await page.touchscreen.tap(200, 400)
  await expect(viewer(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'First Viewer Card' })).toBeVisible()
})

test('a pull down that becomes a pinch does not close it', async ({ page }) => {
  await openOrder(page)
  await openViewer(page)

  await touch(page, (progress) =>
    progress <= 0.5
      ? [[200, 300 + 240 * progress]]
      : [
          [200, 420],
          [260 + 60 * progress, 420],
        ],
  )

  await page.waitForTimeout(500)
  await expect(viewer(page)).toBeVisible()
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
