# Move to the next card after a pick

**Status:** ready-for-agent (approved by the owner 2026-12-26, including the architecture and changeability review)
**Branch:** `025-auto-advance`
**Date:** 2026-12-26
**Prototype:** none. The owner agreed to skip it (2026-12-26), because no screen or control is added.

## Problem Statement

On a phone, a picker works through a claimed order one card at a time. Every card takes two taps: "Picked" records it, then "Next" moves on. The second tap adds nothing, because once a card is picked there is nothing left to do on it.

## Solution

Recording a pick also moves the picker to the next card that still needs attention. When none is left after it, the final review opens. If the pick can't be saved, the picker stays on the card and is told.

## User Stories

### Moving on

1. As a picker on a phone, I want recording a pick to take me to the next card, so that each card takes one tap.
2. As a picker, I want this to work the same for one copy ("Picked") and several ("Pulled all 3").
3. As a picker, I want cards I've already picked or reported to be passed over, so that I don't step through finished work.
4. As a picker who skipped a card and came back to it from the final review, I want picking it to take me to the next unfinished card after it, or back to the review if there is none.
5. As a picker, I want the final review to open after the last pick, so that I can count the sleeve before finishing.
6. As a picker, I want finishing the order to stay my own action, so that an order is never finished by a pick.
7. As a picker, I want a new set announced on the card as it is today, so that I know to change boxes.
8. As a picker who goes back to a picked card, I want tapping "Picked ✓" to move me on the same way, without saving again.

### Reported issues

9. As a picker, I want to stay on a card after reporting an issue, as today, so that I can see what was reported.
10. As a picker, I want "Resolved" on a reported issue to move me on, because it records the card as picked.

### Staying safe

11. As a picker, I want to stay on the card and see the error when a pick can't be saved, so that a failed pick is never left behind unseen.
12. As a picker who moves by hand while a pick is saving, I want to stay where I went, so that the app doesn't pull me away.
13. As a picker, I want a double tap on "Picked" to record only the card I was looking at.
14. As a picker, I want a double tap on the last card not to finish the order.
15. As a picker, I want Back, Skip, Next and swiping to work as before and record nothing.
16. As someone picking on a computer, I want the full list to work as before.

## Implementation Decisions

### Shape

- The change is in the web app only. There is no server, database, API or import change.
- **Order grouping** already answers "what comes next in walking order". It gains one more answer: the next unresolved product after a given one, with the set being entered, or the end of the order. It stays a pure function.
- **The order page** still owns saving. Its pick action now tells its caller whether the pick was saved. It knows nothing about moving.
- **The single-card view** still owns which card is showing. It moves after its own pick is saved.

### Rules

- "Unresolved" means neither picked nor reported, as in 016.
- Only products after the current one are considered. Skipped earlier ones are listed on the final review, as today.
- The next product is chosen from the order as it stands after the save.
- The view moves only if the picked card is still the one showing.
- The set announcement appears when the new card is in a different set from the picked one, even if whole sets were passed over.
- On an already picked card, the button moves on and sends nothing to the server.
- Moving still never records anything, and is still never blocked (016 FR-011, FR-019a; PRD §12.1).

### Double taps

- For 500 ms after the app moves the picker on, the button that records a pick does nothing on the new card, and neither does the finish button on the final review. Both sit where the first tap landed.
- The guard matters because the app has no way to return a card to unpicked.
- Moving by hand doesn't start the guard. The buttons don't change appearance during it.

### Architecture and changeability

- **Failures:** a failed save keeps today's message and leaves the card in place. A deleted or closed order is handled as it is today.
- **Likely variation:** moving on after a report would be one more caller of the same move. A different order of cards would change only order grouping.
- **Simplicity:** no setting, library, timer-driven move or undo is added. Moving before the save finishes would be faster on a slow connection, but a failure could then go unnoticed on a card the picker has left.

## Testing Decisions

Good tests here tap what a picker taps and check which card they then see and what was sent to the server.

- **Order page tests at phone size** are the main place, since they cover saving and moving together: moving on, passing over resolved cards, the review after the last, a failed save, moving by hand during a save, "Resolved", staying after a report, a picked card sending nothing, and a double tap on both an ordinary card and the last one.
- **Order grouping tests** cover the next unresolved product: same set, new set, whole sets passed over, and none left.
- **Browser tests** cover picking a whole order without tapping Next, and a real double tap recording one card. Existing browser tests that tap Next after a pick need updating, because that tap would now skip a card.
- Tests of the computer's list should pass unchanged.

## Out of Scope

- Any change to picking on a computer
- Moving on after reporting an issue
- Undoing a pick
- A setting to turn this off
- Finishing the order automatically

## Further Notes

- The build adds this decision to the PRD as §12.2, beside §12.1 "Advancing Never Records". The two agree: a pick may move the picker, but moving never records a pick.
- This changes one result in 018: after "Resolved", the picker used to stay on the card.
