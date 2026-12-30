# Phone picking screen

**Status:** ready-for-agent (approved by the owner 2026-12-28, including the architecture and changeability review)
**Branch:** `027-picking-screen`
**Date:** 2026-12-28
**Prototype:** [`mockup.md`](mockup.md), approved 2026-12-28, design system v3

## Problem Statement

A picker works with the phone in one hand and cards in the other. Today's picking screen spends its top third on buttons, the order number, a progress bar and set details. The facts that find the right card (its number, its variant, how many copies) are small beside that. Its counts ("Product 3 of 5", "1 of 2") don't say what they count. A pick tapped by mistake can't be taken back.

## Solution

The phone's picking screen is rebuilt around the card. One slim line at the top says whose order it is and how many cards are pulled. The card's picture sits beside a very large collector number, with the variant and copies to pull impossible to miss. The buttons stay in thumb reach. For 5 seconds after a pick, "Undo" takes it back.

The screens, wording and states are those in the approved prototype. Where this spec and the prototype disagree, stop and ask the owner. The agreed differences are listed under "Differences from the prototype".

## User Stories

### Knowing where I am

1. As a picker, I want the customer's name at the top, or the order number when there is no name, so that I know whose order I'm picking.
2. As a picker, I want "5 of 9 cards pulled" under the name, counting every copy, so that I can check it against the cards in my hand.
3. As a picker, I want a bar with one segment for each different card, green when picked, orange when reported and outlined for the current one, so that I see my place without reading a number.
4. As a picker on an order with more than 12 different cards, I want one plain bar of cards pulled, because tiny segments can't be read.
5. As a picker, I want the set's name with how many cards to pull from it ("5 cards"), so that I know what to take from that box.
6. As a picker, I want the first card of a new set highlighted, with the same words after "New set" ("New set · 5 cards"), so that I know to change boxes.
7. As a picker, I want long customer, set and card names shown whole, so that I never match on part of a name.

### Finding the right card

8. As a picker, I want the collector number to be the largest thing on the screen, so that I can find the card in the box.
9. As a picker, I want the variant in a solid color, so that I don't pull a non-foil for a foil.
10. As a picker, I want the condition, and any language other than English, beside the number.
11. As a picker, I want to tap the picture to see it larger, as today.
12. As a picker, I want "No image" when there is no confident picture, and "No number" when there is no number, so that nothing is guessed.
13. As a picker, I want a full-width orange "Pull 4 copies" just above the buttons when there is more than one copy, so that I can't miss it.
14. As a picker, I want a number in the card's name left out when it only repeats the collector number, so that the name is easier to read.

### Picking

15. As a picker, I want one large button to record the pick ("Picked", or "Pulled all 4"), so that I can work one-handed.
16. As a picker, I want a line above the button saying what comes next, and whether it is in a new set.
17. As a picker, I want Back, Skip and Report issue under the button, and swiping between cards, to work as today and record nothing.
18. As a picker, I want the phone to vibrate briefly when a pick is saved, where the phone allows it.
19. As a picker, I want a double tap never to record a card I haven't seen, or to finish the order.
20. As a picker who goes back to a picked card, I want "Picked ✓" to move me on without saving again, as today.
21. As a picker on a slow connection, I want to move on and pick another card while one is still saving.

### Undoing a pick

22. As a picker, I want "Picked Hollow Wurm · Undo" for 5 seconds after a pick, so that I can take back a mistake.
23. As a picker, I want the same after the last card, on the final review.
24. As a picker, I want Undo to take me back to that card as it was before.
25. As a picker who tapped "Resolved" by mistake, I want Undo to bring the report back exactly as it was.
26. As a picker, I want to be told when an undo couldn't be saved and to try again, so that I don't believe a card is unpicked when it isn't.

### When something goes wrong

27. As a picker, I want a pick that couldn't be saved to say so on that card, so that I can try again.
28. As a picker who has moved on, I want "Couldn't save Hollow Wurm" with "Go to it", kept until I open that card, so that a failed pick is never missed.
29. As a picker, I want a report or a "Resolved" that couldn't be saved to keep its panel open, with everything I typed, and the panel not to close while it saves.
30. As a picker, I want to be told when releasing or finishing the order fails, and to be able to try again.
31. As a picker, I want the loading and can't-load messages to work as today.
39. As a picker, I want turning the phone never to lose a report I'm writing or a message about a card that wasn't saved, so that I don't type it again or miss a card. (Added by the owner 2026-12-29.)

### Reporting an issue

32. As a picker, I want the report form to slide up over the card, with the same fields as today.
33. As a picker, I want a tap beside the form not to throw away what I typed.
34. As a picker, I want a reported card to show its issue, open its details, and offer "Next card" in place of "Picked", as today.

### The rest of the order

35. As a picker, I want order details behind "⋯": order number, type, cards pulled, "See the whole order", "Print label" and "Release order".
36. As a picker, I want the final count to work as today, with "5 different cards pulled" in place of "5 products pulled".
37. As someone picking on a computer, I want the list to work as before.
38. As a manager, I want to trust that an undone pick is really undone, so that an order never shows as picked when a card isn't.

## Implementation Decisions

### Shape

- The single-card picking view is rebuilt. The computer's list, the ending screen, the label and the larger image are not.
- The server gains one action: undoing a pick.
- There is **no database change**.

### Undoing a pick on the server

- A new request on an order's line, beside the existing pick and report-issue requests, with the same sign-in, claim, packed and closed rules and the same reply (the order as saved).
- It is one more kind of change in the picking module's existing "record an outcome" operation. That keeps one place that locks the order, checks the claim and works out the order's status. No second path to those rules is added.
- **What it restores:** a line that was ever reported goes back to its newest report, with that report's own person and time. A line that was never reported goes back to having no outcome, person or time.
- This needs no stored history. Reports are never deleted, and a line with no outcome has never been reported, because only reporting or picking changes a line and neither can clear it. Undo keeps that true.
- **Nothing to undo:** if the line isn't picked, the server changes nothing and answers with the order as it is. "Try again" is then safe when the first undo was saved but its reply was lost.
- The order's status is worked out again as after any outcome: a fully picked order goes back to in progress, or to needs attention when a report returns or it was finished before.
- The 5 seconds are only how long the button shows. The server doesn't enforce them. Turning the phone takes the button away; the pick stays saved (owner, 2026-12-29).
- An undo is logged like a pick: employee, line, order and resulting status. No names. A refused undo is logged as a refused pick is.

### Who owns what in the web app

- **The order page** still owns saving. Picks, reports, undos and releases go through it, and each tells its caller whether it was saved. It also keeps which lines are saving and which failed, so turning the phone doesn't lose a failure. On the list, a failed pick shows in the page's usual error message. It says "Try again" for a pick or a report, on a computer too, because refreshing would lose a report being written (owner, 2026-12-29). The next action there takes that message away, as today, but the card's own message is still waiting when the phone is turned back.
- **The order page also owns the report being written**, one at a time, for the list and the single-card view alike. Turning the phone moves it between its row and the panel with everything typed, also while it is saving or after it failed. Turned upright, the phone shows the card being reported.
- **The single-card view** owns what is on screen: the current card, the review, the open panel, the Undo offer and the double-tap guard.
- **Order grouping** stays a set of pure functions and gains what the new screen counts, such as each set's cards.
- **The report form** stays one form, shared with the computer's list. Only the phone puts it in a panel.

### Saving

- Today only one line at a time can be marked as saving. That becomes one mark per line, so "Saving…" shows only on the card being saved.
- A reply updates only the line it was for. Two saves can then finish in either order without one hiding the other.
- After a saved pick the view moves on only if that card is still showing (025).
- Finishing still waits for saves in progress, as today. If one of them fails, finishing stops: the order stays open, the failure is said where the picker is, and a report keeps everything typed (owner, 2026-12-29). While an undo is saving, Finish does nothing, and once finishing starts, Undo is gone.
- If the claim was lost, for example because a manager released the order, trying again can never work. The page then reads the order again and shows who has it, as it already does for an order closed on TCGplayer.

### The line above the button

It shows one thing at a time, in this order:

1. Finishing failed
2. Undo failed, with "Try again", until the picker moves
3. A saved pick, with Undo, for 5 seconds
4. This card's pick wasn't saved
5. Another card's pick wasn't saved, with "Go to it", until that card is opened
6. What comes next (nothing on the final review)

### Double taps

- Any move made by the big button starts the 500 ms guard from 025, including "Picked ✓" and "Next card". So does an undo. Moving by hand doesn't.

### Look

- Built from design system v3 tokens and components. The segments, the line above the button, the set highlight and the solid variant tag stay local to this screen, because nothing else uses them. If a second screen needs one, it moves into the design system then.
- The card and its facts are centered in the space between the set and the buttons.
- When space runs out, the picture shrinks first. Nothing may overlap or be cut off at 320 px wide. The prototype's longest example runs over there by about 11 pixels, and the build must fix it.
- Rarity is not shown on this screen.

### Differences from the prototype

The owner approved these on 2026-12-28:

1. **"Print label" goes in the "⋯" panel**, once something is picked. Today's picking screen has this button at the top, and the prototype left it out by mistake. Removing it was never discussed.
2. **A lost claim reloads the order** instead of saying "Try again".
3. The loading and can't-load screens stay exactly as they are today, since the page doesn't yet know who holds the order.

### Architecture and changeability

- **Boundaries:** the server decides what an undo restores; the web app never sends the earlier state. A phone with an old copy of the order can't bring back the wrong report.
- **Failures:** an undo can fail in the ways a pick can, and uses the same results.
- **Likely variation:** undo on the computer's list would be one more caller of the same request. Undoing a report would need a decision about reports, which are never deleted; it isn't prepared for here.
- **Simpler options turned down:** delaying the save for 5 seconds would need no server change, but a closed browser would lose the pick. Storing the earlier state on each line would need a database change for something the reports already tell us.

## Testing Decisions

Good tests here do what a picker does and check what they then see and what was sent or saved. They don't check styles or internal state.

Every test uses a place where the app is already tested. No new one is added.

- **Order page tests at phone size** are the main place, since they cover saving and moving together. They cover every state in `mockup.md`: undo from the next card and from the review, undo bringing back a report, a failed undo, the offer ending after 5 seconds, a failed save on the card and after moving on, two saves finishing out of order, a failed report keeping its text, turning the phone with a report open, a lost claim, the double-tap guard, and "Print label" in the panel. The move-on tests from 025 are the model.
- **Order grouping tests** cover the new counts.
- **Orders API tests** against a real database are the main place for the server: undo of a first pick, undo of a resolved report, the person and time restored, a line that isn't picked, someone else's order, a packed and a closed order, a missing line, and the order's status after each. The existing pick and report tests are the model.
- **The picking concurrency tests** gain an undo racing a release: an unclaimed order is never left in progress.
- **Browser tests** cover what only a real browser shows: picking a whole order, a real undo, a real double tap, and nothing overlapping or cut off at 320, 375 and 390 px, including the longest names. The phone order page test already checks names at 320 and 390 px.
- Tests of the computer's list should pass unchanged. Phone tests that look for the old counts, buttons or messages are updated.
- Before release, a person tries it on an iPhone: Undo, swiping, the panels and the longest names. The prototype was only checked by script in a desktop browser.

## Out of Scope

- Any change to the computer's list, including its word "products"
- The same list on a phone, for someone who isn't picking the order
- Undoing a report, or undoing a pick after the 5 seconds
- Undo on a computer
- The ending screen, the label and the packing desk
- Picking without a connection
- Pulling cards for several orders at once

## Further Notes

- **PRD changes**, made in the build as amendment A22:
  - §12.2: a pick can be undone for 5 seconds on a phone.
  - §13: a new set is announced with its number of cards, not products as well.
  - §18: on a phone, progress is shown as cards pulled and one segment per different card. "Product 3 of 5" and the position in the set are gone from it. The owner removed both on 2026-12-28 because they were read as sets.
- This changes two earlier results: 025 left undo out, and 016 counted products and the position in the set.
- An undone pick leaves no trace on the line itself. The log keeps both the pick and the undo, and reports stay on record.
