# 02: The new card layout

**What to build:** The phone's picking screen is rebuilt around the card, below the top bar. The picture sits beside a very large collector number, copies to pull can't be missed, and the main button is in thumb reach. The top bar and the order name under it stay as they are until ticket 03. Match the [prototype](../mockup/prototype.html).

**Blocked by:** 01

**Status:** done

- [x] The set's name shows with the number of cards to pull from it, counting every copy: "5 cards", or "1 card"
- [x] Moving into a different set highlights that line until the picker leaves the card: "New set · 5 cards". There is no position in the set
- [x] The collector number is the largest text. "/191" shows as "of 191" under it. With no number it says "No number"
- [x] The variant is in a solid color, and absent when there is none. Condition and any language other than English follow. Rarity is not shown
- [x] The card's name shows whole. A trailing "(0714)" is left out only when it repeats the collector number
- [x] The picture opens larger with its magnifier, as today. With no confident picture it says "No image" and offers nothing to tap
- [x] More than one copy shows a full-width orange "Pull 4 copies" above the buttons, and one copy shows nothing
- [x] The line above the main button says what comes next: "Same set" or "New set: …" with the card's name, or "Review the order" on the last card
- [x] The main button says "Picked", "Pulled all 4", "Saving…" or "Picked ✓". On a reported card it says "Next card", and the issue's name opens its details
- [x] Back, Report issue and Skip sit under it. Skip reads "Next" on a resolved card and "Review" on the last. A reported card has no Report issue there
- [x] Moving by button or swipe records nothing. A tap on "Picked ✓" moves on without saving
- [x] Every move made by the main button starts the 500 ms guard, so a double tap never records an unseen card or finishes the order. Moving by hand doesn't start it
- [x] A saved pick vibrates the phone briefly, longer when it enters a new set. Phones that can't vibrate are unaffected
- [x] The card and its facts are centered in the space. When space runs out the picture shrinks first
- [x] A browser test shows nothing overlapping or cut off at 320, 375 and 390 px wide, including the prototype's "No image, long text" example
- [x] Turning the phone and back keeps the same card
- [x] Styles use design system v3 tokens and components. New pieces stay local to this screen
- [x] The set's card count is tested in order grouping, which stays pure functions
- [x] PRD §13 is updated for how a new set is announced, as amendment A22

## Comments

- 2026-12-28: The line above the main button says where that button leads, so it passes over cards already picked or reported. The prototype always named the very next card, which would send the picker to the wrong set.
- 2026-12-28: That line wraps, so a long set or card name shows whole. The prototype cut it off with "…".
- 2026-12-28: If a small phone still has too little room after the picture has shrunk, the card scrolls. The copies to pull, the reported issue and the buttons stay in view. This needs a reported foil with several copies and very long names on a 320 px phone.
- 2026-12-28: As in the prototype, a card opened from the final review doesn't highlight its set. Turning the phone away and back keeps the card, but not the highlight.
