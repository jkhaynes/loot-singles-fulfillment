VERDICT: CHANGES

## Findings
1. [Important] `prototype.html:93`, seen at `#orders/long` and `#home/long` with Names set to Short. "Bartholomew Christopherson-Montgomery III" shows as "Bartholomew I.": the initial comes from the suffix, not the surname. A "Jr." would show "J.". Whoever matches that against a pulled order looks for the wrong surname, and the owner is judging the Short option from this rule. Fix: skip suffixes (Jr, Sr, II, III, IV) when taking the initial, so it shows "Bartholomew C.".

## Notes
- `#pick/long`, phone: the name is cut to "Maximiliana-Alexandria Fe..." and the surname can't be read on that screen. At 390 px this starts at roughly 25 characters, so some ordinary double-barrelled names would be cut too. Letting the name wrap, with the number beside or under it, costs one line.
- Home "Needs attention" and "Being picked" rows, and the "released" message, show the name without the number. With Dana Whitfield's two orders, "Dana Whitfield released" doesn't say which one. The claim, delete and already-picking messages do show both.
- Short names, for the owner's decision: two different customers with the same first name and last initial would look alike, told apart only by the number.
- `#orders/long` at about 700 px: a very long name breaks in the middle of a word in the Order column, and order numbers wrap onto two lines up to about 900 px. No sideways scroll at 320, 700 or 900 px.

## How this was tested
Headless Chromium at 390x844 and 1180x860: the home, orders, pick and finish states, Full and Short names, claim while holding, claim of a taken order, release and delete one order. No page errors and no sideways page scroll. No-names orders show the number in the name's place on every screen checked, and the label carries no name. Not tested: real devices, Lavish.
