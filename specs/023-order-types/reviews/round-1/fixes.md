Starting commit: 036ac568617d436c72d435bc0c50d4ed01de8ed5

## Findings
1. ui and ux, the order code is squeezed out of the phone picking bar: fixed in 6429579, test "the picking bar shows the whole order code at ..." (`order-page-phone.spec.ts`, 320 and 390 px, both types, with and without Print label)
   Once Print label appears, the bar shows the type as its icon (the one the Orders list uses on a phone). Until then it keeps the prototype's full tag. Print label stays in the bar.
2. ui, the bottom bar floats mid-screen on a phone: fixed in 6429579, tests "the main button of ... sits at the bottom of the screen" (`order-page-phone.spec.ts`) and "a completed pick ends on a screen stating the card count, and prints a label" (`pick-handoff.spec.ts`)
3. ui, the status line differs from the prototype: fixed in 6429579, tests "shows no status line on your own order, before or after the last line is confirmed" and "shows the whole order, and who is picking it, when someone else holds it" (`OrderDetailPage.test.tsx`)
   Existing tests that read the old status line now check the card count, the reported issue or the Orders list.
4. ux, a cancelled order held in the review area is taken off with no word of its cards: not changed, because it needs a product decision and is waiting for the owner's answer
   Still open. Which orders the result names, and the wording, are the owner's to settle; then the spec is updated first.

## Check
From `frontend/`:
- `npx prettier --check .`: clean
- `npm run build`: passes
- `npx oxlint`: the 2 known warnings
- `npx vitest run`: 490 passed
- `npx playwright test`: all passed (55, plus one temporary screenshot test, since deleted)

The backend was not changed, so its own tests were not run.
