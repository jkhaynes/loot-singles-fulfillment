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
- [x] The computer's list uses the same form, in place as today


## Comments

- 2026-12-28: If the phone is turned sideways while a report is saving and it then fails, the list says so in its usual message. What was typed is lost, because the panel is not there any more.
- 2026-12-29: Turned back upright, the card says a report that failed meanwhile, until the picker leaves it or opens a new report.
- 2026-12-29: With the report in a panel, nobody on a phone can finish while a report is still saving. The browser test for finishing during a save now holds back a pick instead, and the page test does it on the list.
- 2026-12-29: A failed report replaces an earlier failed pick on the same card. The card still shows as not picked.
