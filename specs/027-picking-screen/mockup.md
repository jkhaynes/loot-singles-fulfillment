# Prototype: phone picking screen

Approved: 2026-12-27
Design system: v3
Prototype: mockup/prototype.html

Open a state with `prototype.html#<screen>/<state>`. The screen is for phones only; the computer's list view does not change. `mockup/directions.html` is the earlier comparison of layouts (today, A, B, C, D and D2). The owner chose D2, and only `prototype.html` is approved.

## Screens and states
- Picking one card (`#pick`): one card, several copies, just picked, new set, no image with very long text, no collector number, already picked, reported issue, long customer name, no customer name, 48 products, saving, slow connection, save fails, save fails after moving on, report fails, resolve fails, release fails, undo fails, loading, loading slowly, can't load
- Final review (`#review`): all picked, some left, finish fails
- Panels over the card: order details, report an issue, reported issue, larger image
- Finished (`#done/finished`), home and released are stand-ins. Those screens stay as they are today.

## What was approved
- **Top:** one slim line with Home, the customer's name (the order number when there is no name), the position in the order and "⋯". Under it, one progress segment per product: green for picked, orange for a reported issue, the current one outlined.
- **More than 12 products:** one plain progress bar of cards pulled, in place of segments.
- **"⋯":** holds the order number, the order type, cards pulled, "See the whole order" and "Release order".
- **Set:** its name, and the position in the set. A new set is highlighted for as long as its first card shows, with "New set · 2 cards" counting copies.
- **Card:** the image beside a very large collector number, then the variant and the condition, with a language other than English. The name is below. Card and facts are centered in the space. Rarity is not shown, and a number in the name that only repeats the collector number is left off.
- **More than one copy:** a solid orange "Pull 4 copies" bar just above the strip and buttons.
- **Strip above the buttons:** says what is next, and warns when that is a new set.
- **Buttons:** a full-width Picked ("Pulled all 4"), then Back, Report issue and Skip.
- **Undo:** after a pick is saved, the strip shows "Picked <name>" with Undo for 5 seconds, also on the final review. Undo returns to that card as it was before, so undoing "Resolved" brings the report back. The owner chose this on 2026-12-27; it replaces 025's decision to leave undo out.
- **Double taps:** any move made by the big button starts the 500 ms guard, so a second tap can't record the next card or finish the order.
- **Saving:** only the card being saved says "Saving…". Moving on and picking the next card is never blocked.
- **A save that fails:** the message stays on the card. If the picker has moved on, "Couldn't save <name>." stays with "Go to it" until they open that card.
- **Issues:** the report form slides up from the bottom. A report or "Resolved" that can't be saved keeps its panel open, with what was typed. The panel can't be closed while it saves.
- **A pick vibrates the phone** briefly where the browser allows it.
- Tapping the image opens it larger (024), and swiping moves between cards and records nothing, both as today.

## For the spec to settle
- PRD §18 asks for progress in physical cards to be always visible. The prototype shows it only behind "⋯" and on the final review, as today's phone screen does. The owner was told and has not decided.
- Nothing in the application un-picks a card today, so Undo needs a new server action.
- The segments, the strip and the solid variant tag are not in design system v3. Add them there or keep them local to this screen.
- On a 320 px wide phone, the longest example overlaps by a few pixels.
