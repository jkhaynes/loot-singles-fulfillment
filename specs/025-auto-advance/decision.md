APPROVE

## Why
The change does what the owner-approved spec asks, stays inside the web app's phone view, and touches no server code, access rule, dependency, config or design file. All five round 1 reviews pass, their notes are cleanups or older behavior, and the branch merges cleanly with `origin/main`. There is no `scripts/check`, so I ran every CI quality gate check at ddf7e0d, plus the browser suite, and all passed: lint, formatting, type check and build, 538 frontend tests, 522 backend unit tests, 449 integration tests and 67 browser tests.

## Acceptance criteria
"moveOn" is `frontend/tests/orders/OrderDetailPage.moveOn.test.tsx`. I read it in full and ran it with the suite.

1. A saved pick shows the next unresolved card: met. moveOn "walks the order on picks alone" and "passes over cards already picked or reported".
2. With none left after it, the review opens, lists skipped cards, and the order isn't finished: met. moveOn, the order grouping test for earlier unresolved products, and `pick-handoff.spec.ts`; the review's list of skipped cards is unchanged and covered by `mobile-picking.spec.ts`.
3. A new set is announced, even past whole sets: met. moveOn and the order grouping tests.
4. A card opened from the review follows the same rule: met. moveOn "returns to the review after picking a skipped card", and `mobile-picking.spec.ts`.
5. "Picked ✓" moves on and sends nothing: met. moveOn.
6. "Resolved" moves on once saved: met. moveOn and `mobile-issue-card.spec.ts`.
7. Reporting or editing a report stays on the card: met. moveOn for a report, `mobile-issue-card.spec.ts` for an edit.
8. A failed save stays and shows the error, for "Picked" and "Resolved": met. moveOn, one test each.
9. A picker who moved by hand during the save stays where they went: met. moveOn, for moving ahead, to the review, and turning the phone.
10. Record and finish do nothing for 500 ms, then work: met. moveOn, and `move-on-after-pick.spec.ts`, which I read and ran: real touch taps 60 and 250 ms apart record one card and don't finish the order.
11. Moving by hand doesn't start the delay: met. moveOn "records at once after moving by hand".
12. Back, Skip, Next, Review and swiping record nothing and are never blocked: met. The guard is only on the record and finish buttons; covered by `mobile-picking.spec.ts` and the swipe test in `card-viewer.spec.ts`.
13. The computer's list behaves as before: met. No existing unit test file for it changed. `packing-desk.spec.ts` only waits for a better sign that the list has loaded.
14. Order grouping and phone-size order page tests exist: met. The commit holds tests and code together, so the test-first order can't be confirmed from git.
15. Browser tests pick a whole order without Next, and double tap with real touch: met. `pick-handoff.spec.ts` and `move-on-after-pick.spec.ts`.
16. Existing browser tests are updated and all pass: met. 67 of 67.
17. The PRD has §12.2, dated 2026-12-26: met. Read in the diff.
