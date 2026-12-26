VERDICT: CHANGES

## Checks
No `scripts/check` exists, so I ran the steps of `pr-quality-gate.yml` that this change can affect, plus the browser tests.

- `npm run lint` (frontend): pass (2 warnings, both in files this branch does not touch)
- `npm run format:check`: pass
- `npm run build`: pass
- `npm run test`: pass (519 of 519, 33 files)
- `npx playwright test`: **fail** (64 passed, 1 failed: `card-viewer.spec.ts:157`, the pinch zoom test)
- `npx playwright test card-viewer -g pinching --repeat-each=12`: **fail** (8 passed, 4 failed)
- `dotnet csharpier check backend`: pass
- Backend build and tests: not run (no backend file changed)

## Findings
1. [Important] frontend/e2e/card-viewer.spec.ts:178-181 The new pinch zoom test is flaky: it failed in the full run and in 4 of 12 repeats, always with `turned.x` = 433.625 where it expects under 422. That number is the portrait drag offset (366) applied to the landscape card, so `cardBox` was read before the `resize` handler in `cardGestures.ts` had pulled the card back within reach. `setViewportSize` does not wait for that event. In my own unloaded probe of the same gestures the card had settled at x = 67.625 on every one of 24 turns, so this looks like a race in the test rather than in the app. Fix: wait for the settled position (`await expect.poll(...)` on the card's box, then assert both edges), and confirm with `--repeat-each=12`. If the position never settles while polling, the fault is in the resize handling and needs fixing there.

2. [Important] frontend/src/features/orders/OrderDetailPage.tsx:384-392 Looking at a card on an order you do not yet hold moves where picking starts. On a phone, open an unclaimed order, tap the image of the 5th of 5 products, close it, then tap Claim: the picking screen opens at "Product 5 of 5" (reproduced in a headless browser at 390x844 and 360x640). `openImage` sets `pickingLineId` whether or not the order is this person's, and `FocusedPickView` then takes it as `initialLineId`. The same happens through `useState(openCard?.lineId ...)` after a refresh with a card open on an unclaimed order. Before this change picking always started at the first card. Spec story 3 is "check a card without claiming the order", so this is likely in real use, and the set-by-set walk starts part way through. Fix: only remember the opened card as the picking position while the order is the picker's to pick (`canRecordOutcome`), covering both places, and keep the turned-phone case that `OrderDetailPage.cardViewer.test.tsx` already tests. Add a page test: open a later card on an unclaimed order, close, claim, expect the first card.

## Notes
- Ticket criteria with no test: "A computer has no extra zoom" (ticket 02), and the zoom cursor and hover outline on list images (ticket 01). Both follow from the CSS and from the gestures listening to touch only.
- When the viewer is not shown although the history entry holds `openCard` (line gone or without an image after a refresh), that entry stays, so one press of Back appears to do nothing. Rare.
- Pinch, swipe and Back still need trying on a real phone before release, as ticket 02 and the spec say.
