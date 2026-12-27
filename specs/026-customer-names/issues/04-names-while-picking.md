# 04: Names while picking, finishing and in messages

**What to build:** The picker sees whose order it is on the order page, on every card, on Pick complete, and in messages about one order.

**Blocked by:** 01: Names arrive and show in Orders

**Status:** done

**Spec:** user stories 9 to 13, 19, and 7 and 8 on these screens in [`spec.md`](../spec.md)
**Prototype:** `#pick` and `#finish`, every state; messages in `#home/taken` and `#orders/taken` ([`mockup.md`](../mockup.md))

- [x] The order page is headed by the name with the full number under it, whoever holds the order
- [x] On a phone, a line under the top bar shows the name and the number on every card and on the final review; it replaces the short code in the bar
- [x] Pick complete shows the name above the number, for finished and held orders
- [x] Messages about claiming, already picking, releasing and deleting one order, and about an order kept from deletion, say "name (number)"; without a name they say the number
- [x] An order without a name shows its number once, and long names wrap
- [x] The label's data and the printed label carry no name, and tests prove it
- [x] The packing slip privacy tests pass unchanged
- [x] Quantity, card details and picking buttons keep their emphasis and still fit a phone screen
- [x] A browser test covers the picking screen and Pick complete at phone and computer size
- [x] Behaviour is written test-first; all existing tests pass
