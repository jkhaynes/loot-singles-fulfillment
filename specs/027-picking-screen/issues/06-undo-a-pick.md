# 06: Undo a pick

**What to build:** For 5 seconds after a pick is saved, the line above the main button says "Picked Hollow Wurm" with Undo. Undo takes the picker back to that card as it was before, including its report if the pick was a "Resolved". See "Undoing a pick on the server" in the [spec](../spec.md).

**Blocked by:** 05

**Status:** ready-for-agent

**On the server**

- [ ] A new request undoes a line's pick, through the same operation that records picks and reports, and answers with the order as saved. There is no database change
- [ ] A line that was never reported goes back to no outcome, person or time
- [ ] A line that was reported goes back to its newest report, with that report's own person and time
- [ ] A line that isn't picked is left alone, and the answer is the order as it is, so repeating an undo is safe
- [ ] Refusals match a pick's: not your claim, packed, closed, no such order, no such line
- [ ] The order's status is worked out again: a fully picked order returns to in progress, or to needs attention when a report returns or it was finished before
- [ ] An undo racing a release never leaves an unclaimed order in progress
- [ ] Undos and refused undos are logged as picks are, with no names

**On the phone**

- [ ] The offer shows after every saved pick, on the next card and on the final review. It reads "Picked all 4 · Tidecaller Adept" for several copies
- [ ] It ends after 5 seconds, or when another pick starts
- [ ] Undo goes back to the card, brings back its new-set highlight if it had one, and starts the double-tap guard. The count and segments follow
- [ ] While it saves it says "Undoing…". Finish does nothing meanwhile, and Undo is gone once finishing begins
- [ ] A failed undo says "Couldn't undo. Hollow Wurm is still picked." with "Try again", until the picker moves
- [ ] The line shows one thing at a time, in the order the spec gives
- [ ] A tap on "Picked ✓" saves nothing and offers no Undo
- [ ] A computer offers no Undo
- [ ] Browser tests cover a real undo and a real double tap over a whole order
- [ ] PRD §12.2 is updated, completing amendment A22
