import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onePixelPng } from './support/fixtureImages'
import { servedLine, signInAsHolder } from './support/servedOrder'

// 027: what only a real browser shows about the phone's picking screen. Nothing may overlap or be
// cut off, on the narrowest phone, with the longest text.
test.use({ isMobile: true, hasTouch: true })

const IMAGE = 'https://static.e2e-fixtures.local/card.png'

const longest = servedLine({
  id: 3,
  set: 'The Lantern Coast: Tales of the Seventh Harbor',
  productName: "Bartholomew's Everburning Lantern of the Drowned Harbor (Borderless)",
  collectorNumber: '#482',
  variant: 'Etched Foil',
  condition: 'Moderately Played',
  language: 'Japanese',
  quantity: 2,
})
const reported = {
  ...longest,
  set: 'Served Set',
  quantity: 1,
  imageUrl: IMAGE,
  collectorNumber: '#219/191',
  pickOutcome: 'hasIssue',
  currentIssue: {
    issueType: 'inventoryDiscrepancy',
    requiredQuantity: null,
    foundQuantity: null,
    note: null,
    reportedByEmployeeName: 'Sam',
    reportedAt: '2026-10-01T15:00:00Z',
  },
}

async function openCard(page: Page, line: object) {
  const held = await signInAsHolder(page)
  await page.route(IMAGE, (route) => route.fulfill({ contentType: 'image/png', body: onePixelPng }))
  await page.route('**/api/orders/999027', (route) =>
    route.fulfill({
      json: {
        ...held,
        orderId: 999027,
        tcgplayerOrderId: 'E2E-SCREEN-A1B2C',
        // The same long set and name again, so the line saying what is next is as long as it gets.
        lines: [line, { ...longest, id: 4, productLine: 'Riftbound' }],
      },
    }),
  )
  await page.goto('/orders/999027')
  await expect(page.getByRole('article')).toBeVisible()
}

/** Nothing is measured while a card slides in. */
const cardArrived = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((each) => each.finished)))

/** Every piece of text and every button, whole, inside the screen and on top of nothing else. */
async function expectNothingCutOffOrOverlapping(page: Page) {
  await cardArrived(page)
  const problems = await page.locator('main').evaluate((main) => {
    const found: string[] = []
    const visible = (element: Element) => element.getBoundingClientRect().height > 0
    const pieces = [...main.querySelectorAll('h1, h2, p, button, a, small, span, strong')].filter(
      (element) =>
        visible(element) &&
        !element.closest('.zoomable__mark') &&
        ([...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        ) ||
          element.matches('.zoomable')),
    )
    const name = (element: Element) =>
      element.textContent?.trim().slice(0, 40) || element.className.toString()
    for (const element of pieces) {
      const box = element.getBoundingClientRect()
      if (box.left < 0 || box.right > innerWidth + 0.5 || box.top < 0 || box.bottom > innerHeight)
        found.push(`${name(element)} is off the screen`)
      if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0)
        found.push(`${name(element)} is cut off`)
    }
    for (const [index, first] of pieces.entries())
      for (const second of pieces.slice(index + 1)) {
        if (first.contains(second) || second.contains(first)) continue
        const a = first.getBoundingClientRect()
        const b = second.getBoundingClientRect()
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (across > 1 && down > 1) found.push(`${name(first)} overlaps ${name(second)}`)
      }
    const card = main.querySelector('article')!
    if (card.scrollHeight > card.clientHeight + 1)
      found.push(`the card has to be scrolled by ${card.scrollHeight - card.clientHeight}`)
    return found
  })
  expect(problems).toEqual([])
}

for (const [width, height] of [
  [320, 568],
  [320, 640],
  [360, 640],
  [375, 640],
  [390, 640],
  [375, 667],
  [390, 844],
])
  test.describe(`at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } })

    for (const [name, line] of [
      ['one card', servedLine({ id: 1, productName: 'Hollow Wurm', imageUrl: IMAGE })],
      ['no image and the longest text', longest],
      ['a reported card with a long name', reported],
    ] as const)
      test(`nothing overlaps or is cut off: ${name}`, async ({ page }) => {
        await openCard(page, line)
        await expectNothingCutOffOrOverlapping(page)
      })

    test('nothing overlaps or is cut off: undoing a pick with a long name', async ({ page }) => {
      await openCard(page, longest)
      await page.route('**/lines/*/pick', (route) =>
        route.fulfill({
          json: { lines: [{ ...longest, pickOutcome: 'picked' }] },
        }),
      )
      await page.route('**/lines/*/undo-pick', (route) => route.abort())
      await page.getByRole('button', { name: 'Pulled all 2' }).click()
      await expect(page.getByRole('status')).toContainText('Picked all 2 · Bartholomew')
      await expectNothingCutOffOrOverlapping(page)

      await page.getByRole('button', { name: 'Undo' }).click()
      await expect(page.getByRole('alert')).toContainText("Couldn't undo. Bartholomew")
      await expectNothingCutOffOrOverlapping(page)
    })

    test('nothing overlaps or is cut off: a failed pick with a long name, once moved on', async ({
      page,
    }) => {
      await openCard(page, longest)
      await page.route('**/lines/*/pick', (route) => route.abort())
      await page.getByRole('button', { name: 'Pulled all 2' }).click()
      await expect(page.getByRole('alert')).toContainText("Couldn't save this pick")
      await expectNothingCutOffOrOverlapping(page)

      let fail: () => void = () => {}
      const held = new Promise<void>((resolve) => (fail = resolve))
      await page.route('**/lines/*/pick', async (route) => {
        await held
        await route.abort()
      })
      await page.getByRole('button', { name: 'Pulled all 2' }).click()
      await page.getByRole('button', { name: 'Skip' }).click()
      fail()
      await expect(page.getByRole('alert')).toContainText("Couldn't save Bartholomew")
      await expectNothingCutOffOrOverlapping(page)

      await page.getByRole('button', { name: 'Go to it' }).click()
      await expect(page.getByRole('alert')).toContainText("Couldn't save this pick")
    })
  })

// The picture is how the picker confirms the card, so it gives way only when space runs out.
for (const [width, height] of [
  [320, 568],
  [360, 640],
  [390, 640],
  [390, 844],
])
  test(`the picture is full size when there is room at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openCard(page, servedLine({ id: 1, productName: 'Hollow Wurm', imageUrl: IMAGE }))
    const picture = (await page.locator('.focused-pick__image').boundingBox())!
    expect(picture.width / width).toBeCloseTo(0.444, 2)
  })

test('the report panel has its buttons under each other, at full width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openCard(page, servedLine({ id: 1, productName: 'Hollow Wurm' }))
  await page.getByRole('button', { name: 'Report issue' }).click()
  const panel = page.getByRole('dialog', { name: 'Report issue' })
  const box = async (name: string) => (await panel.getByRole('button', { name }).boundingBox())!
  const field = (await panel.getByLabel('Issue type').boundingBox())!
  const [submit, cancel] = [await box('Submit Issue'), await box('Cancel')]
  expect(submit.width).toBeCloseTo(field.width, 0)
  expect(cancel.width).toBeCloseTo(field.width, 0)
  expect(cancel.y).toBeGreaterThanOrEqual(submit.y + submit.height)
  expect(submit.height).toBeGreaterThan(cancel.height)
})

test('turning the phone keeps a report being written', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openCard(page, servedLine({ id: 1, productName: 'Hollow Wurm', quantity: 4 }))
  await page.getByRole('button', { name: 'Report issue' }).click()
  await page.getByLabel('Issue type').selectOption('damaged')
  await page.getByLabel('Quantity found').fill('3')
  const note = page.getByLabel('Note (optional)')
  await note.fill('Corner is bent.')

  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('article', { name: /Hollow Wurm/ }).getByLabel('Note')).toHaveValue(
    'Corner is bent.',
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('dialog', { name: 'Report issue' })).toContainText('Hollow Wurm')
  await expect(note).toHaveValue('Corner is bent.')
  await expect(page.getByLabel('Issue type')).toHaveValue('damaged')
  await expect(page.getByLabel('Quantity found')).toHaveValue('3')
})

test('the number is the largest text on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openCard(page, servedLine({ id: 1, productName: 'Hollow Wurm', quantity: 4 }))
  const size = (text: string) =>
    page
      .getByText(text, { exact: true })
      .evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
  for (const other of ['Served Set', 'Hollow Wurm', 'Pull 4 copies', 'Pulled all 4'])
    expect(await size('#001')).toBeGreaterThan(await size(other))
})

for (const [width, height] of [
  [320, 568],
  [320, 640],
  [320, 693],
  [390, 640],
  [375, 667],
  [390, 844],
])
  for (const number of ['#219/191', '#SWSH284', '#OP01-001'])
    test(`${number} stays on one line at ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openCard(
        page,
        servedLine({ id: 1, productName: 'Hollow Wurm', collectorNumber: number }),
      )
      await cardArrived(page)
      const text = page.getByText(number.split('/')[0]).first()
      const { lines, right } = await text.evaluate((element) => {
        const range = document.createRange()
        range.selectNode(element.firstChild!)
        return { lines: range.getClientRects().length, right: range.getBoundingClientRect().right }
      })
      expect(lines).toBe(1)
      expect(right).toBeLessThanOrEqual(width)
    })

test('with more text than a small phone can hold, only the card scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openCard(page, { ...reported, set: longest.set, quantity: 2 })

  for (const must of [/Inventory Discrepancy/, /^Next card$/])
    await expect(page.getByRole('button', { name: must })).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Pull 2 copies')).toBeInViewport({ ratio: 1 })
  const name = page.getByRole('heading', { level: 2 })
  await name.scrollIntoViewIfNeeded()
  await expect(name).toBeInViewport({ ratio: 1 })
})
