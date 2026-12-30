VERDICT: CHANGES

## Checks
- `npx tsc -b` (frontend): pass
- `npx oxlint src tests e2e`: pass (the 2 expected old warnings)
- `npx prettier --check src tests e2e`: pass
- `npx vitest run`: pass (41 files, 681 tests)
- `dotnet csharpier check backend/src backend/tests`: pass
- `dotnet test` (unit and integration), in a scratch clone of the branch at HEAD with the normal build layout: pass. With `--artifacts-path` outside the repo, and inside the clone, some tests failed only because they locate the repo root and fixtures relative to the build output.
- Playwright: not run. Relied on the reported full run at this code (102 of 102).

## Findings
1. [Important] frontend/src/features/orders/OrderDetailPage.tsx:264-285 A pick or report that fails while Finish is waiting for it is now dropped without a word. `handleFinish` awaits `Promise.allSettled(pendingWrites)`, the failed write lands only in `failedSaves`, the finish succeeds, and line 284 (`setFailedSaves(new Map())`) erases it before the ending screen can show it. On `main` the failure went into `actionError`, which stayed visible above "Pick complete". Inputs: on a phone, a pick still saving, then "Review", "Finish picking", and the pick fails; on a computer or a phone turned sideways, a report still saving, then Finish, and the report fails. The order is finished, the label and the server don't have the outcome, and the picker believes it was saved. A reported issue lost this way is exactly what "picking issues must not be silently ignored or dropped" forbids, and it defeats spec story 28. The existing test "is what the message is about" only covers a finish that then fails. Fix (test first, on phone and computer, with the finish succeeding): don't let a failure that arrived during this finish be cleared unseen. Either keep it in the ending screen's message, as `main` did, or stop finishing when an awaited write failed (as line 268 already does for a reread), so the card's message and "Go to it" are still there. Failures the picker had already seen before tapping Finish can still be cleared.

## Notes
- OrderDetailPage.tsx:487-500: on the list (computer, or phone sideways), starting a report on card B while card A's report is still saving replaces the single `openReport`. If A then fails, A's typed text is gone. `main` behaved the same way, and the spec says one report at a time, but story 39 makes it worth a look.
- FocusedPickView.tsx (`failedUndo` message): when an undo was saved but its reply was lost, "Couldn't undo. X is still picked." is not true on the server. If the picker moves on instead of tapping "Try again", the screen keeps showing the card as picked until the order is read again.
- FocusedPickView.tsx (`undo`): "Picked" on the next card stays enabled while an undo is saving, so a pick started then can be followed by the undo pulling the picker back to the earlier card. Both saves stay correct.
- OrderDetailPage.tsx:416-419: after a refusal because the order was packed, `openReport` survives the reread, so a phone still holding the order reopens a report that can never save (Cancel closes it).
