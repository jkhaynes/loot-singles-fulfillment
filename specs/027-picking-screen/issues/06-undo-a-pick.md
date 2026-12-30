# 06: Undo a pick

**What to build:** For 5 seconds after a pick is saved, the line above the main button says "Picked Hollow Wurm" with Undo. Undo takes the picker back to that card as it was before, including its report if the pick was a "Resolved". See "Undoing a pick on the server" in the [spec](../spec.md).

**Blocked by:** 05

**Status:** done

**On the server**

- [x] A new request undoes a line's pick, through the same operation that records picks and reports, and answers with the order as saved. There is no database change
- [x] A line that was never reported goes back to no outcome, person or time
- [x] A line that was reported goes back to its newest report, with that report's own person and time
- [x] A line that isn't picked is left alone, and the answer is the order as it is, so repeating an undo is safe
- [x] Refusals match a pick's: not your claim, packed, closed, no such order, no such line
- [x] The order's status is worked out again: a fully picked order returns to in progress, or to needs attention when a report returns or it was finished before
- [x] An undo racing a release never leaves an unclaimed order in progress
- [x] Undos and refused undos are logged as picks are, with no names

**On the phone**

- [x] The offer shows after every saved pick, on the next card and on the final review. It reads "Picked all 4 · Tidecaller Adept" for several copies
- [x] It ends after 5 seconds, or when another pick starts
- [x] Undo goes back to the card, brings back its new-set highlight if it had one, and starts the double-tap guard. The count and segments follow
- [x] While it saves it says "Undoing…". Finish does nothing meanwhile, and Undo is gone once finishing begins
- [x] A failed undo says "Couldn't undo. Hollow Wurm is still picked." with "Try again", until the picker moves
- [x] The line shows one thing at a time, in the order the spec gives
- [x] A tap on "Picked ✓" saves nothing and offers no Undo
- [x] A computer offers no Undo
- [x] Browser tests cover a real undo and a real double tap over a whole order
- [x] PRD §12.2 is updated, completing amendment A22


## Comments

- 2026-12-29: The Undo line comes before "this card wasn't saved", as the spec orders them. A failure it covers doesn't count as seen, so it is said afterwards.
- 2026-12-29: Report issue and a reported card's details wait while an undo is saving, because the undo moves the picker to another card and would take a half-written report along.
