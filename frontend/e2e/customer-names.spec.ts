import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { signInAsHolder } from './support/servedOrder'

// 026: whose order it is, on Home. What Home shows is served here, so no other spec's orders
// change it. The names are made up.

const LONG_NAME = 'Bartholomew Featherstonehaugh-Cholmondeley'
const NUMBER = 'F8433182-7B9B3B-BC75E'

const sizes = [
  { name: 'a phone', width: 390, height: 844, isPhone: true },
  { name: 'a computer', width: 1280, height: 800, isPhone: false },
]

const nextOrder = (customerName: string | null, tcgplayerOrderId: string) => ({
  orderId: 9001,
  tcgplayerOrderId,
  customerName,
  fulfillmentType: 'shipping',
  orderedAt: null,
  cardCount: 3,
  sets: ['Served Set'],
})

async function serveHome(page: Page, overrides: object) {
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({
      json: {
        hasOrders: true,
        readyToPick: {
          inStorePickup: { count: 0, next: null },
          shipping: { count: 1, next: nextOrder(LONG_NAME, NUMBER) },
        },
        needsAttention: { count: 0, first: null },
        beingPicked: { count: 0, first: [] },
        waitingToBePacked: 0,
        activeClaim: null,
        importedTypes: ['inStorePickup', 'shipping'],
        ...overrides,
      },
    }),
  )
  await page.goto('/')
}

/** The name is above the number, all of it shows, and nothing runs off the side. */
async function expectNameAboveNumber(page: Page) {
  const name = page.getByRole('heading', { name: LONG_NAME })
  const number = page.getByText(NUMBER, { exact: true })
  await expect(name).toBeVisible()
  await expect(number).toBeVisible()
  const nameBox = (await name.boundingBox())!
  expect(nameBox.y + nameBox.height).toBeLessThanOrEqual((await number.boundingBox())!.y + 1)
  expect(await name.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true)
}

for (const { name: size, width, height, isPhone } of sizes) {
  test.describe(`on ${size}`, () => {
    test.use({ viewport: { width, height }, isMobile: isPhone, hasTouch: isPhone })

    test('Home names the customers', async ({ page }) => {
      const { claimedByEmployeeId } = await signInAsHolder(page)
      await serveHome(page, {
        needsAttention: {
          count: 1,
          first: {
            tcgplayerOrderId: 'FLAGGED',
            customerName: 'Marcus Oyelaran',
            productName: 'Mewtwo',
            issueType: 'cardNotFound',
          },
        },
        beingPicked: {
          count: 2,
          first: [
            {
              employeeId: -1,
              employeeName: 'Sam',
              tcgplayerOrderId: 'SAMS',
              customerName: 'Priya Ramanathan',
            },
            {
              employeeId: claimedByEmployeeId,
              employeeName: 'E2E Picker Seven',
              tcgplayerOrderId: 'MINE',
              customerName: null,
            },
          ],
        },
      })
      if (isPhone) await page.getByRole('tab', { name: /^shipping/i }).click()

      await expectNameAboveNumber(page)
      await expect(page.getByRole('link', { name: /^needs attention/i })).toContainText(
        'Marcus Oyelaran · Mewtwo',
      )
      const sams = page.getByText('Sam is picking Priya Ramanathan')
      const mine = page.getByText('You are picking MINE')
      expect((await mine.boundingBox())!.y).toBeGreaterThan((await sams.boundingBox())!.y)
    })

    test('Home names the customer of the order being picked', async ({ page }) => {
      await signInAsHolder(page)
      await serveHome(page, {
        activeClaim: {
          orderId: 9002,
          tcgplayerOrderId: NUMBER,
          customerName: LONG_NAME,
          fulfillmentType: 'shipping',
          cardCount: 3,
          pulledCount: 1,
        },
      })

      await expectNameAboveNumber(page)
      await expect(page.getByRole('link', { name: /resume/i })).toBeVisible()
    })
  })
}
