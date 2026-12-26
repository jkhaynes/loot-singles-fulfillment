ESCALATE

## Why
The code is ready: I found no defect, both tickets are done, round 2 passed on every lens, and the checks pass. One condition in the approved spec is still open: a person must try pinch, swipe and Back on a real phone before release. Merging to `main` deploys to production, so that check has to happen before the merge, and no agent can do it.

## Acceptance criteria
I ran the frontend checks at e6f80c2: lint, format check, build, unit tests and all 65 browser tests pass. The project has no `scripts/check`, and no backend file changed, so I did not run the backend build or tests. `git merge-tree` against `origin/main` reports no conflicts.

"Page", "viewer" and "browser" below mean `OrderDetailPage.cardViewer.test.tsx`, `CardViewer.test.tsx` and `card-viewer.spec.ts`. I read all three.

Ticket 01
1. Opens from the picking screen and the list, held or not: met, page tests.
2. Image and closing line only, styled as the prototype: met, page test "shows the image only"; the UI review compared it with the prototype, and the app's styles match `design/`.
3. Magnifier on the picking screen only; zoom cursor and outline in the list: met, page test for the mark; cursor and outline read in the CSS and checked in the UI review.
4. No image, nothing to tap: met, page test and `LineCardImage.test.tsx`.
5. Tap, click or Esc closes, with "Tap" or "Click" wording: met, page, viewer and browser tests.
6. Back closes it and no extra history step is left: met in Chromium, page and browser tests. Not tried on a real phone.
7. Refresh shows it again; a missing line or image opens nothing: met, page and browser tests.
8. Stays open when the layout switches: met, page tests.
9. Shows the current image at once, then the sharper one, with the slow and failed messages: met, viewer tests.
10. No loading message without a larger version: met, viewer test.
11. A double tap over Picked records nothing, and taps work again after 400 ms: met. This was my spot-check: the browser test taps the real Picked button's position twice, 60 and 250 ms apart, and counts every write. It passes.
12. Records nothing, doesn't reload, returns to the same card and scroll position: met, page and browser tests.
13. Swiping between cards still works from the image: met, browser test.
14. Tests at each level, and existing tests pass: met.

Ticket 02
1. Pinch zooms 1 to 3 times around the fingers: met in Chromium, browser test.
2. Drag moves a zoomed card within its edges, also after a turn: met in Chromium, browser test.
3. Pinch and drag never close it, a tap afterwards does: met in Chromium, browser tests.
4. Swipe past 90 px closes, a shorter one springs back: met in Chromium, browser tests at 200 px and 60 px.
5. The first tap after a flick works: met in Chromium on the viewer and, after the 400 ms guard, on the page.
6. A closing swipe presses nothing and keeps the same card: met in Chromium, browser test.
7. The page behind doesn't zoom or scroll: met in Chromium, browser tests.
8. Always opens unzoomed: met, browser test.
9. No extra zoom on a computer: met by reading the code; only touch events zoom. No test asserts it directly.
10. Browser tests with real touch input: met, at a realistic speed through Chromium's touch input.
11. Real-phone check noted for the owner: noted, but the check itself is **not done**.

## For the owner
Before merging, open an order you hold on the phones the shop uses (an iPhone and an Android phone, if both are used) and check:

1. Tap the image. Pinch in, drag around, let go: it stays open. Then tap: it closes.
2. Open it again and swipe down: it closes, on the same card.
3. Open it again and use the phone's Back button or gesture: it closes and you are still on the order.
4. Double tap low on the open card, over where Picked sits: nothing is recorded.
5. Zoom in fully on a pale card and drag to the bottom: "Tap anywhere to close" doesn't hide the collector number, and is readable enough for you.
6. After closing, see whether a grey outline stays around the image. The prototype does this too, so it is a matter of taste.

If 1 to 4 work and you are happy with 5 and 6, this can go to a PR and merge once CI is green. If not, the files to look at are `frontend/src/features/orders/cardGestures.ts` (touch), `frontend/src/features/orders/CardViewer.tsx` (closing and the double-tap guard) and `design/components.css` (the line and the outline).
