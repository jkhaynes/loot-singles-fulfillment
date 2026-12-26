# 01: Move to the next card after a pick

**What to build:** On a phone, recording a pick takes the picker to the next card that is neither picked nor reported, or to the final review when none is left after it. A pick that can't be saved keeps them on the card, and a double tap never records a card they haven't seen or finishes the order.

**Blocked by:** None (can start immediately)

**Status:** done

**Spec:** all user stories in [`spec.md`](../spec.md)

### Moving on

- [x] After "Picked" or "Pulled all N" is saved, the next unresolved card after it shows; picked and reported cards are passed over
- [x] With no unresolved card after it, the final review opens, still listing any card skipped earlier; the order isn't finished
- [x] A card in a different set from the picked one announces the new set, even when whole sets were passed over
- [x] Picking a card opened from the final review follows the same rule
- [x] "Picked ✓" on an already picked card moves on by the same rule and sends nothing to the server
- [x] "Resolved" on a reported issue moves on once saved
- [x] Reporting an issue, or editing a report, stays on the card as today

### Staying safe

- [x] When a save fails, the card stays and today's error shows, for "Picked" and for "Resolved"
- [x] A picker who moved by hand while the pick was saving stays where they went
- [x] For 500 ms after the app moves the picker on, the record button on the new card and the finish button on the review do nothing; both work normally afterwards
- [x] Moving by hand doesn't start that delay
- [x] Back, Skip, Next, Review and swiping still record nothing and are never blocked

### Done when

- [x] The computer's list behaves as before, and its tests pass unchanged
- [x] Behavior is written test-first: order grouping tests for the next unresolved product, and order page tests at phone size for the rest
- [x] A browser test picks a whole order without tapping Next, and another double taps with real touch and records one card
- [x] Existing browser tests that tapped Next after a pick are updated; all tests pass
- [x] The PRD has the decision as §12.2, dated 2026-12-26
