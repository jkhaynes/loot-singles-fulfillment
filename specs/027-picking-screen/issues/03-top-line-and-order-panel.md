# 03: The slim top line and "⋯" panel

**What to build:** One slim line replaces the top bar and the order name while picking on a phone. It says whose order it is and how many cards are pulled, with the progress segments under it. Everything else about the order moves behind "⋯".

**Blocked by:** 02

**Status:** done

- [x] The top line holds Home, the customer's name and "⋯". With no name it shows the order number. A long name shows whole
- [x] "5 of 9 cards pulled" sits under the name and counts every copy of picked cards. A reported card doesn't count
- [x] There is no "Product 3 of 5" or other position number
- [x] Up to 12 different cards show one segment each: green when picked, orange when reported, the current one outlined
- [x] More than 12 show one plain bar of cards pulled. Tested at 12 and 13
- [x] "⋯" opens a panel with the order number, type, cards pulled, "See the whole order", "Release order" and Close
- [x] "Print label" is in the panel once something is picked or reported, and works as today
- [x] "See the whole order" opens the final review
- [x] A release that fails keeps the panel open and says "Couldn't release this order. Try again." The panel can't be closed while releasing
- [x] The final review keeps the top line, without the count or segments. It says "5 different cards pulled", and otherwise works as today, including cards reported or not looked at
- [x] A finish that fails says so above the Finish button, and it can be tried again
- [x] An order closed on TCGplayer, the loading screens, the can't-load screen and the ending screen are as today
- [x] Someone not picking the order, and anyone on a computer, sees no change
- [x] A browser test shows nothing cut off in the top line at 320, 375 and 390 px, with a long name and with no name. It replaces the test of the old top bar
- [x] PRD §18 is updated for how a phone shows progress, as part of amendment A22

## Comments

- 2026-12-28: If a pick is still saving when "⋯" is opened, the card behind may move on, but the panel stays open. A release that fails is then still seen.
- 2026-12-28: Closing "⋯" before the label has loaded cancels the print, because the button goes with the panel. It can be asked for again.
