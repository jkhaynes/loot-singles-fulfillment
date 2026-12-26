Starting commit: 145d12f62add148f9aa003b73023caf4707fab42

## Findings
1. code, pinch zoom browser test is flaky after the phone is turned: fixed in 7b3aa9d, test `pinching zooms to three times at most, and a drag then moves the card`
   - The test now polls until the card has settled, then checks both edges. It passed 12 of 12 repeats, so the race was in the test and the resize handling is unchanged.
2. code, looking at a card before claiming moves where picking starts: fixed in 191687a, tests `starts picking at the first card, whichever was looked at before claiming` and `starts picking at the first card after a refresh with another one open`
   - A successful claim now clears the remembered card. That one place covers both opening a card and refreshing with one open, so `openImage` needs no `canRecordOutcome` check as the review suggested.
   - Both tests failed on the finding before the fix. The turned-phone tests for a held order are unchanged and pass.
   - The page tests' fake history now has the order's own entry under a refreshed open card, as a browser does.

## Check
There is no `scripts/check`, so these are the frontend steps of `pr-quality-gate.yml` plus the browser tests, all run in `frontend/`:

- `npm run lint && npm run format:check && npm run build && npm run test`: pass (521 of 521 tests)
- `npx playwright test card-viewer -g pinching --repeat-each=12`: pass (12 of 12)
- `npx playwright test`: pass (65 of 65)
- Backend build, tests and `csharpier`: not run, no backend file changed
