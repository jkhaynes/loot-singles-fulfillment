# 09: Update orders from TCGplayer

**What to build:** "Get new orders" becomes "Update orders". One press takes off the orders finished or cancelled on TCGplayer, then brings in new ones, and says what changed.

**Blocked by:** 03: Managers choose what is imported

**Status:** done

**Spec:** user stories 15-20, 23-27 in [`spec.md`](../spec.md)
**Prototype:** import: running, done, no-new, only-finished, tcgplayer-down, cancelled, slow-import ([`mockup.md`](../mockup.md))

- [x] The button and wording match the prototype everywhere they appear
- [x] Every order not closed or deleted is checked, whatever its type, source or the current choices
- [x] Shipping orders close on Shipped, Delivered or Cancelled; pickups on Ready for Pickup, Picked Up or Cancelled; every other, missing or unknown status, and any order TCGplayer doesn't return, changes nothing
- [x] An order is never closed just because the open-order search didn't list it
- [x] Statuses are found by name; a missing name stops the update before anything changes
- [x] If TCGplayer fails before every status is read, nothing is closed; a failure or cancel later keeps what was done
- [x] A closed order keeps its reason, time and full history, leaves every list and count, can't be claimed or packed, and is never imported twice
- [x] A closed order that is open again in an imported status comes back with its progress
- [x] A claim and a closure at the same moment can't both take effect unseen, tested against a real database
- [x] The update sets the type and customer order time on orders already here, including ones uploaded with the wrong type
- [x] The result shows new orders by type, how many finished, how many were cancelled, and each cancelled order that was already picked with where it is
- [x] When nothing changed, the page says so
- [x] Existing orders are read many at a time, inside the rate limit; only the needed status fields are read, never customer fields
- [x] Each update is logged as counts, with no customer data
- [x] The upstream request contract and the README describe the update
- [x] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
