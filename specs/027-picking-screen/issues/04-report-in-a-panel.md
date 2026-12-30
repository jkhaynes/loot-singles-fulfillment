# 04: Reporting an issue in a panel

**What to build:** On a phone the report form slides up over the card, and nothing typed is lost when a save fails or a finger lands beside the form.

**Blocked by:** 02

**Status:** done

- [x] Report issue opens a panel from the bottom with the card's name and the same fields and choices as today
- [x] A report that fails keeps the panel open with everything typed, and says "Couldn't save this issue. Try again."
- [x] A saved report closes the panel and stays on the card, which now shows the issue
- [x] A tap beside the report form does nothing. Cancel closes it and records nothing
- [x] The reported issue's details, with Resolved, Edit report and Close, work as today
- [x] A "Resolved" that fails keeps the details open and says "Couldn't save this pick. Try again." One that saves moves on
- [x] Neither panel can be closed while it is saving
- [x] Edit report starts from the current report
- [x] Swiping doesn't change cards while a panel is open
- [x] Turning the phone keeps an open report with everything typed, also while it saves or after it failed. Covered by the order page tests on turning with a report open, and by one browser test
- [x] The computer's list uses the same form, in place as today


## Comments

- 2026-12-29: The owner decided that turning the phone must not lose a report being written or a failed-save message (spec story 39). Before that, a report being written was lost.
- 2026-12-29: The list's form can't be typed in while it saves either, on a computer too: that text would be lost. Cancelling a report that failed also takes its message off the list.
- 2026-12-29: With the report in a panel, nobody on a phone can finish while a report is still saving. The browser test for finishing during a save now holds back a pick instead, and the page test does it on the list.
- 2026-12-29: A failed report replaces an earlier failed pick on the same card. The card still shows as not picked.
