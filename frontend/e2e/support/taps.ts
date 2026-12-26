import type { Page } from '@playwright/test'

/**
 * After a pick moves a phone to the next card or the review, the record and finish buttons ignore
 * taps for half a second (025). A test taps faster than a person, so it waits that out.
 */
export const tapsWorkAgain = (page: Page) => page.waitForTimeout(600)

/** Two taps on the middle of a spot on the screen, whatever is there when the second one lands. */
export async function doubleTap(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  gapMs: number,
) {
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.touchscreen.tap(x, y)
  await page.waitForTimeout(gapMs)
  await page.touchscreen.tap(x, y)
}
