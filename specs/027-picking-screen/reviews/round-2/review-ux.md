VERDICT: PASS

## Findings
None.

## Notes
Checked in the served build at phone sizes, signed in as a seeded picker, with intercepted orders and saves. Round 1 had no findings from this lens.

Checked: the report panel at 390x844, 375x667, 375x600, 360x560, 375x548, 320x568 and 320x460, including a long card name, a failed report and turning the phone both ways (the typed note was kept); the card at 375x548 and 320x460; finishing while a pick fails (the ending screen now says so). Not checked: a real iPhone, its keyboard or its print dialog.

1. Very short screens only (seen at 320x460, about an iPhone SE first generation with the browser bars showing): the report panel now scrolls. If the picker scrolls down to "Submit Issue" and the save fails, "Couldn't save this issue. Try again." is added at the top, out of view, so only the button coming back to life shows that something happened. The panel stays open and the note is kept. At 320x568 and 375x548 the message stayed visible. If it is cheap, scroll the panel to the message when a save fails.
2. A report fails and the phone is then turned: the list says "Couldn't report that issue. Try refreshing the page." Refreshing would lose the note that was just kept. The wording is the computer list's existing message, so it is left as a note.
