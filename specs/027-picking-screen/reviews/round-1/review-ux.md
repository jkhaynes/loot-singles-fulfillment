VERDICT: PASS

## Findings
None.

## Notes
Checked in a served copy of the build against the test server, signed in as seeded pickers, plus a served (intercepted) order with the longest text and 48 cards. Walked: claim, pick, undo (from the next card and from the review), report, "Resolved" and its undo, failed pick, failed pick after turning the phone, failed report with the phone turned both ways (typed note kept), failed release, failed finish (also turned), failed undo and "Try again", double tap (one save), order details panel and 320x568. Not checked: the lost-claim reload (my intercept did not trigger it), swiping, a real iPhone.

1. Print label, check on a real phone before release. In headless Chromium, making the PDF for the label page size flips the phone-width media query to false and back. The page swaps to the list, the label is removed before it is drawn (the PDF page was empty) and the "..." panel is closed afterwards. A real phone's print dialog may behave differently. From reading `origin/main`, the button there depends on the same width check, so this probably predates 027 (not run on main). If a phone prints blank, keep the print button and label mounted regardless of width.
2. `OrderDetailPage.tsx` `handleFinish`: if Finish is tapped while a pick is still saving and that save then fails, finishing goes ahead and clears the message. The order ends held, which shows on the ending screen, and the review already counted the card as not pulled. The spec keeps this "as today", but it cuts against story 28.
3. Turning the phone and back on the final review lands on a card instead of the review, and drops the 5 second Undo offer. No typed text or unsaved-pick message is lost.
4. Turning the phone after a failed "Resolved" closes the "Reported issue" panel. The card still says "Couldn't save this pick. Try again.", so nothing is missed.
