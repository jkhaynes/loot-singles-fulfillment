Starting commit: 9499d8985106ca9d24298d4b85ef51eca2c25506

## Findings
1. code, a save that fails while Finish waits for it is dropped: fixed in 534f272, tests "says on the ending screen that a pick was not saved, on a phone" and "says on the ending screen that a report was not saved, on a computer"
   - The order still finishes, and the ending screen shows the failure in the words `main` used. If several fail during one finish, it shows the newest, as `main` did.
   - Failures from before Finish was tapped are still cleared (test "leaves out a failure the picker had already seen").
   - Whether a failed save should stop the finish instead is a product choice for the owner, so it was not made here.
   - The spec ("Saving") and ticket 05 now say this.
2. ui, the picture shrinks on short phones while there is room: fixed in ff77fa6, tests "the picture is full size when there is room at ..."
   - The short-phone width and height caps are gone. A plain card now measures 173x242 at 390x640, 160x223 at 360x640 and 142x198 at 320x568, as in the prototype. With the longest text at 320x568 it shrinks to 124x173.
   - The overlap checks now also run at 320, 360, 375 and 390 by 640.
3. ui, the report panel's buttons are small and side by side: fixed in ff77fa6, test "the report panel has its buttons under each other, at full width"
   - Only the phone's panel changed. The computer's list form keeps its layout.

Also in ff77fa6: the "stays on one line" browser test now waits for the card to finish sliding in. It failed once at 320x693, a size these changes don't touch, because it measured during the slide.

## Check
There is no check script, so these were run in `frontend`. No backend code changed, so the backend tests were not run.
- `npx tsc -b`: pass
- `npx oxlint src tests e2e`: pass (the 2 expected old warnings)
- `npx prettier --check src tests e2e`: pass
- `npx vitest run`: pass (41 files, 684 tests)
- `npx playwright test`: pass (133 of 133)
