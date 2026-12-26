import { test, expect } from '@playwright/test'
import { onePixelPng, serveFixtureImages } from './support/fixtureImages'

test.beforeEach(async ({ context }) => {
  await serveFixtureImages(context)
})

async function login(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByLabel(/username/i).fill('e2emanager')
  await page.getByLabel(/pin/i).fill('1234')
  await page.getByRole('button', { name: /log in/i }).click()
  await expect(page.getByRole('heading', { name: /^home$|, E2E$/i })).toBeVisible()
}

test('opens an available order and shows its picking details', async ({ page }) => {
  await login(page)

  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()

  await expect(page).toHaveURL(/\/orders\/\d+$/)
  const heading = page.getByRole('heading', { name: /E2E-ORDER-00001/i })
  await expect(heading).toBeVisible()
  await expect(page.locator('header').filter({ has: heading })).toContainText('Ready')
  const line = page.getByRole('article', { name: /Pikachu/i })
  await expect(page.getByRole('group', { name: 'Pokemon · Base Set' })).toContainText('Pikachu')
  await expect(line).toContainText('#58/102')
  await expect(line).toContainText('Near Mint')
  await expect(line).toContainText('2')
  await expect(line.getByText('2', { exact: true })).toHaveAttribute('data-emphasis', 'high')
  await page.addStyleTag({ content: 'html { filter: grayscale(1) }' })
  await expect(line.getByText('2', { exact: true })).toBeVisible()
  await expect(line.getByText('2', { exact: true })).toHaveCSS('font-weight', '800')
  await expect(line.getByLabel('Card image unavailable')).toHaveCount(0)
  await expect(line.getByRole('img', { name: /Pikachu/i })).toHaveAttribute(
    'src',
    'https://static.e2e-fixtures.local/pikachu.png',
  )
  // 016-mobile-picking US3 changed this. The assertion was that an unclaimed order offered no
  // action at all, which is precisely the dead end that feature removed: Claim is now offered
  // here (FR-024). Picking actions still are not, because the order is not held.
  await expect(page.getByRole('button', { name: /^claim$/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /^picked$|report issue|complete/i })).toHaveCount(0)

  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()
  await expect(page.getByRole('heading', { name: /E2E-ORDER-00001/i })).toBeVisible()

  await page.goto('/orders/2147483647')
  await expect(page.getByRole('alert')).toContainText(/this order no longer exists/i)
})

test('falls back to the placeholder for a line whose provider fails, without an error state', async ({
  page,
}) => {
  await login(page)

  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()

  await expect(page).toHaveURL(/\/orders\/\d+$/)
  await expect(page.getByRole('heading', { name: /E2E-ORDER-00001/i })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  const failingLine = page.getByRole('article', { name: /Simulated Provider Failure/i })
  await expect(failingLine.getByLabel('Card image unavailable')).toBeVisible()
  await expect(failingLine.getByRole('img')).toHaveCount(0)

  const workingLine = page.getByRole('article', { name: /Pikachu/i })
  await expect(workingLine.getByRole('img', { name: /Pikachu/i })).toHaveAttribute(
    'src',
    'https://static.e2e-fixtures.local/pikachu.png',
  )
})

test('shows a Magic card image resolved by its own provider', async ({ page }) => {
  await login(page)

  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()

  const line = page.getByRole('article', { name: /Lightning Bolt/i })
  await expect(page.getByRole('group', { name: /^Magic.* · Alpha$/ })).toContainText(
    'Lightning Bolt',
  )
  await expect(line).toContainText('#161')
  await expect(line.getByLabel('Card image unavailable')).toHaveCount(0)
  await expect(line.getByRole('img', { name: /Lightning Bolt/i })).toHaveAttribute(
    'src',
    'https://static.e2e-fixtures.local/lightning-bolt.png',
  )
})

test('shows a Lorcana card image resolved by its own provider', async ({ page }) => {
  await login(page)

  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00001' }).click()

  const line = page.getByRole('article', { name: /Elsa/i })
  await expect(page.getByRole('group', { name: 'Lorcana TCG · The First Chapter' })).toContainText(
    'Elsa',
  )
  await expect(line).toContainText('#207')
  await expect(line.getByLabel('Card image unavailable')).toHaveCount(0)
  await expect(line.getByRole('img', { name: /Elsa/i })).toHaveAttribute(
    'src',
    'https://static.e2e-fixtures.local/elsa.png',
  )
})

// 020 R31: an API line stores TCGplayer's 75px thumbnail; the page asks for the larger rendition
// first and falls back to the stored URL when it fails. TCGplayer's CDN is stubbed in the browser,
// the product id is invented, and any other request to a TCGplayer host fails the test, so nothing
// leaves the browser.
test('shows the larger TCGplayer rendition first and falls back to the stored thumbnail', async ({
  context,
  page,
}) => {
  const product = 'https://tcgplayer-cdn.tcgplayer.com/product/990001'
  const stored = `${product}_75w.jpg`
  const renditions = [`${product}_400w.jpg`, `${product}_in_1000x1000.jpg`]
  const requested: string[] = []
  const unexpected: string[] = []
  let releaseRendition = () => {}
  const renditionMayFail = new Promise<void>((resolve) => (releaseRendition = resolve))

  // Registered first, so it only sees what the CDN route below doesn't: any other TCGplayer host.
  await context.route(/^https?:\/\/([^/]+\.)?tcgplayer\.com\//i, (route) => {
    unexpected.push(route.request().url())
    return route.abort()
  })
  await context.route('https://tcgplayer-cdn.tcgplayer.com/**', async (route) => {
    const url = route.request().url()
    requested.push(url)
    if (renditions.includes(url)) {
      // Held until the test has seen the rewritten src, then answered with an error.
      await renditionMayFail
      return route.fulfill({ status: 404, body: '' })
    }
    if (url === stored) {
      return route.fulfill({ contentType: 'image/png', body: onePixelPng })
    }
    unexpected.push(url)
    return route.abort()
  })

  await login(page)
  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00018' }).click()
  await expect(page.getByRole('heading', { name: /E2E-ORDER-00018/i })).toBeVisible()
  const line = page.getByRole('article', { name: /Synthetic CDN Card/i })
  const image = line.getByRole('img', { name: /Synthetic CDN Card/i })

  await expect(image).toHaveAttribute('src', renditions[0])
  await expect(image).toHaveAttribute('srcset', `${renditions[0]} 400w, ${renditions[1]} 1000w`)
  releaseRendition()

  await expect(image).toHaveAttribute('src', stored)
  await expect(image).not.toHaveAttribute('srcset')
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0)
  await expect(line.getByLabel('Card image unavailable')).toHaveCount(0)
  expect(requested[0]).toMatch(/_(400w|in_1000x1000)\.jpg$/)
  expect(requested).toContain(stored)
  expect(unexpected).toEqual([])
})

// 016-mobile-picking T015 — set-aware picking (spec US1, PRD §13).
test('groups an order by game and set, and loses no line doing it', async ({ page }) => {
  await login(page)

  await page.getByRole('link', { name: /^orders/i }).click()
  await page.getByRole('link', { name: 'E2E-ORDER-00006' }).click()
  await expect(page.getByRole('heading', { name: /E2E-ORDER-00006/i })).toBeVisible()

  // Magic before Pokemon; sets alphabetical within each game. The seed deliberately supplies
  // its lines in neither order, so passing here cannot be an accident of input order.
  const groups = page.getByRole('group')
  await expect(groups).toHaveCount(5)
  await expect(groups.nth(0)).toHaveAttribute('aria-label', 'Magic · Aetherdrift')
  await expect(groups.nth(1)).toHaveAttribute('aria-label', 'Magic · Bloomburrow')
  await expect(groups.nth(2)).toHaveAttribute('aria-label', 'Pokemon · Black Bolt')
  await expect(groups.nth(3)).toHaveAttribute('aria-label', 'Pokemon · Surging Sparks')
  // A line whose set was never recorded still gets a box, sorted last within its game.
  await expect(groups.nth(4)).toHaveAttribute('aria-label', 'Pokemon · Set not recorded')

  // Totality: five seeded lines in, five rendered out. A grouping bug that dropped one would
  // hide work the picker must do.
  await expect(page.getByRole('article')).toHaveCount(5)
  await expect(page.getByRole('article', { name: /Mystery Promo/i })).toBeVisible()

  // One product line, three physical cards — the distinction that matters at the box.
  const blackBolt = page.getByRole('group', { name: 'Pokemon · Black Bolt' })
  await expect(blackBolt).toContainText('1 product')
  await expect(blackBolt).toContainText('3 cards')
})
