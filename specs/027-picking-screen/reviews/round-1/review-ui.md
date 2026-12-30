VERDICT: CHANGES

## Findings
1. [Important] Picking card on a short phone (640 px tall or less): the picture shrinks while there is still room for it. `FocusedPickView.css`, `@media (max-height: 640px)`, sets `--picture-width: 34vw` and `height: min(100%, 47.5vw)` whether or not space has run out. Measured on the plain "one card" state (build picture vs prototype picture):
   - 390x641: 173x242 vs 173x242.
   - 390x640: 133x185 vs 173x242, with 104 px of the card area left empty.
   - 360x640: 122x171 vs 160x223, with 122 px empty.
   - 320x568: 109x152 vs 142x198, with 75 px empty.

   The prototype keeps the picture at 44.4% of the width and lets it give up height only as needed. The spec says "When space runs out, the picture shrinks first", and the picture is how the picker confirms the card. Fix: keep the full picture width and cap on short phones, and let the flex layout shrink it only when the content needs the space. If a long number or the facts need the narrower picture, keep that without the fixed `47.5vw` cap leaving empty space. Check again that nothing overlaps at 320 px with the longest example.

2. [Important] Report issue panel, buttons (all phone widths, including the failed-save state): the build shows a small "Submit Issue" and a bordered "Cancel" side by side at the bottom left, about 44 px tall. The approved prototype (`#pick/report-error`, or Report issue on `#pick/normal`) has a full-width large primary Submit button with a full-width quiet Cancel under it. That also matches the other two panels in the build (Reported issue and order details), which stack full-width large buttons. Fix: inside `.focused-pick__report` only, lay out the form's actions that way with the design system's `btn--large`. The computer's list form stays as it is.

## Notes
- Final review rows show "Hollow Wurm (0714)", while the card, the Next line, the Undo line and the prototype's review show "Hollow Wurm". `mockup.md` says the review is "as today", so this is not a finding, but using `cardName()` in the phone's `OrderFinish` would match.
- Final review with a failed finish: there is a gap of about 13 px between the red line and the dock. In the prototype the line sits flush on the dock.
- The Reported issue panel shows a full date and time ("10/1/2026, 11:00:00 AM") where the prototype shows "just now". This is the existing shared component.
- Everything else matched the prototype side by side at 390x844, with spot checks at 320x568 and 360x640: card states, new set, segments and the plain bar, the message line states, order details (with "Print label", an agreed difference), reported issue, larger image and final review. The "Next" line wraps instead of being cut off, as ticket 02 records. Nothing overlapped or clipped in the states checked.
- The desktop list at 1280 px and the phone status filter panel, which now uses the shared `Sheet`, look unchanged.
