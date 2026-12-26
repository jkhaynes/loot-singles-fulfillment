VERDICT: CHANGES

## Findings
1. [Important] `prototype.html#home/pickups-off`, and `#home/empty` then Import a packing slip PDF then Home (390x844). Phone Home opens on an empty Pickup tab while there is work elsewhere. After the PDF fallback (TCGplayer down) the screen says "No pickups ready to pick / Get new orders", with no Start picking button, although 1 order is ready. It is under the "Not known" tab, which is cut off at the right edge. With pickups turned off, a picker gets "A manager can turn them on" and no button to the 6 shipping orders. Fix: whenever the chosen tab is empty and anything is ready, the empty state shows "See N orders" (switch to All), including when that type is turned off. This replaces the "Get new orders" button in that case.
2. [Important] `#home/unknown`, `#orders/unknown` (390x844). The fourth tab does not fit (475px of tabs in 366px): only "No" shows and its count is off screen. Nothing says the row scrolls, so a picker on the Pickup tab will not know there are orders to check. Fix: a shorter phone label such as "No type" and tighter tab padding, so all four fit.
3. [Important] `#orders/holding` and `#orders/taken` (390x844). Scroll down and press Claim while already holding an order, or on an order someone else just took. The button shows "Claiming…", then nothing visible happens: the warning is added above the tabs, far off screen (about 360px above the view in `holding`). The picker will keep tapping. Fix: put the message inside the sticky tabs-and-chips block, or show it as the existing toast.
4. [Important] `#pick/shipping-free`. The switcher state for a free shipping order shows "This order no longer exists", so the owner cannot review it. The seed tests `^pick\/free` but the state is named `shipping-free` (prototype.html line 160). Fix: match `shipping-free`.

## Notes
- `#orders?status=needsAttention`: after using a Home status row, tapping Home and then Orders in the menu still shows the filtered list (1 order). On the phone the pressed chip is partly off screen. Consider resetting the filter when Orders is opened from the menu.
- `#import/slow-import`, cancel part way: "3 of 17 orders checked", "No orders came in" and "12 already imported" appear together. Dropping the "already imported" line on a cancelled import would be simpler.
- `#orders/unknown`: orders with no order time sort to the top of a list labelled "Oldest customer order first". This may be what you want, since they need checking; the spec should say which.
- `#finish/runs-out`, then run out of both types: "Nothing else is ready to pick" leaves only "Print again" and the small "‹ Home". A "Go to Home" button would close the loop.
- Pick screen (stand-in, so not a finding here): on the phone a double tap on "Picked" also marks the next card, unseen; on the computer a double click picks and then un-picks. The build must not copy this.
- Pick screen: refreshing on "Count the sleeve" returns to the last card.
- `#orders`, Delete orders: "10 orders will be kept because they've been claimed" also counts picked and packed orders. This is the wording the app already ships.

## How this was tested
Headless Chromium at 390x844 and 1280x900: screenshots of the switcher states (no page errors, no sideways page scroll), plus scripted flows for running out of both types, refresh, back, double taps, cancelling and leaving an import, the settings dialog, claim conflicts and the picker role. Not tested: real touch devices, actual printing, a real file picker, and Lavish itself.
