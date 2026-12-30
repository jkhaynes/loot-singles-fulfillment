# 05: Failed picks are never missed

**What to build:** A pick that couldn't be saved says so on its card. If the picker has already moved on, the message follows them until they go back to that card.

**Blocked by:** 02

**Status:** done

- [x] A failed pick keeps the picker on the card, with "Couldn't save this pick. Try again." above the main button. The button works again
- [x] If the picker has moved on, the line says "Couldn't save Hollow Wurm." with "Go to it", on other cards and on the final review
- [x] "Go to it" opens that card, where the first message shows
- [x] The message goes when that card is saved, or when the picker has opened it and moved away. The card still counts as not picked
- [x] With several failed picks, they are shown one after another and none is lost
- [x] A failure takes the place of the "Next" line. Finishing's own failure comes before it
- [x] Turning the phone doesn't lose a failure. On the list it shows in the page's usual error message
- [x] Order page tests cover a failure on the card, after moving on, on the review, and two at once


## Comments

- 2026-12-29: The list has one message line, so with several failures it shows the newest, and the next action there takes that message away, as before. Turned upright, each still waits for its card (spec story 39).
- 2026-12-29: A pick or report that fails while the order is finishing is said on the ending screen, in the list's words. A failure from before Finish was tapped is not repeated there.
