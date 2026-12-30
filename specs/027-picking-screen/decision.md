ESCALATE

## Why
The code is in good shape: I found no blocking bug, every final-round review passes, every ticket is done, and the checks pass. It still can't merge unread, because a merge deploys to the shop and three things are open: two product decisions that were put to the owner and not answered, and the try-out on an iPhone that the spec requires before release. The reviews also noted a possible blank label when printing from a phone, which only a real phone can settle.

## Acceptance criteria
Checked at fc587bf. "Tested" means I found the tests by name or read them, and they passed in my runs.

1. Ticket 01, save each card on its own: met. Tested in `OrderDetailPage.saving.test.tsx`: two saves at once, replies out of order, finishing waits, lost claim on pick, report, finish and release.
2. Ticket 02, new card layout: met. Tested in `FocusedPickView.test.tsx`, `OrderDetailPage.moveOn.test.tsx` and `phone-picking-screen.spec.ts` (nothing overlapping or cut off at 320, 360, 375 and 390 px). With the most text possible at 320x568 the card scrolls, as the ticket records.
3. Ticket 03, top line and "⋯" panel: met. Tested in `OrderDetailPage.orderPanel.test.tsx` and `order-page-phone.spec.ts`. Whether "Print label" really prints on a phone is not proven (see below).
4. Ticket 04, report in a panel: met. Tested in `OrderDetailPage.issuePanels.test.tsx`, and in a real browser for turning the phone with a report half written.
5. Ticket 05, failed picks are never missed: met as written. Tested in `OrderDetailPage.failedPicks.test.tsx`, with the ending screen in `OrderDetailPage.saving.test.tsx`. One narrow gap: a pick that fails while the "Undo" line covers its message, followed by Finish within those 5 seconds, is never announced. The review still lists that card as not picked.
6. Ticket 06, undo a pick: met. This was my spot-check. I read the server change and its API, packed, closed, deleted and release-race tests, the page tests, and the browser test that undoes real picks and reloads. The server restores the newest report with its own person and time, and refuses what a pick would be refused.

Checks I ran (there is no check script, so these are the CI gate's commands):
- Backend: build and CSharpier pass; 561 unit and 507 integration tests pass.
- Frontend: lint (2 old warnings), 684 tests, build and formatting pass.
- Browser: 81 tests pass, in the six spec files that cover the phone screens. I did not rerun the whole suite; the fixer reported 133 of 133.
- `git merge-tree` against `origin/main`: no conflicts.
- No database, dependency, CI, hook, sign-in or design system change. The visible differences from the prototype are recorded in the spec or tickets.

## For the owner
Two decisions:

1. **Should a failed save stop the order from finishing?** Today, if a pick or report is still saving when Finish is tapped and that save fails, the order finishes anyway. It goes to a manager as needing attention, and the ending screen says the save failed. For a report, what the picker typed is lost. The alternative is to stay on the order so the picker can try again. See `handleFinish` in `frontend/src/features/orders/OrderDetailPage.tsx`.
2. **Should the 5-second Undo survive turning the phone?** Today it disappears, and turning the phone back from the final review lands on a card. No pick, report or failed-save message is lost. See `undoableLineId` in `frontend/src/features/orders/FocusedPickView.tsx`.

If today's behavior is fine for both, no code change is needed. Record the answers in `spec.md`.

One check, on a real iPhone, before merging:

- Undo, swiping, the panels (with the keyboard open) and the longest names, as the spec asks.
- "⋯", then "Print label", on an order with something picked. In a desktop browser set to phone size, the UX reviewer got a blank label page, because printing briefly makes the page think it isn't on a phone. It probably happens on `main` too, but nobody has confirmed that. If the label is blank, fix it before merging. See `canReprint` in `OrderDetailPage.tsx` and `frontend/src/features/labels/PrintLabelButton.tsx`.

Worth knowing, not blocking: if a report fails and the phone is then turned sideways, the message says "Try refreshing the page". Refreshing would lose the note that was just kept. "Try again" would be safer wording (`failedSaveMessages` in `OrderDetailPage.tsx`).
