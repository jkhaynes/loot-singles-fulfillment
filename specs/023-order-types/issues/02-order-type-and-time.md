# 02: Every order has a type and an order time

**What to build:** Every order is an in-store pickup or a shipping order, and knows when the customer placed it if TCGplayer says. Someone uploading a packing slip PDF says which type it holds. The existing order list, order page and picking screens show the type and the customer's order time, and no longer show the import time. Pickups are still skipped by "Get new orders" until ticket 3.

**Blocked by:** 01: New look and navigation

**Status:** ready-for-agent

**Spec:** user stories 12, 13, 14, 33 in [`spec.md`](../spec.md)
**Prototype:** import/packing-slip ([`mockup.md`](../mockup.md))

- [ ] An order cannot be created without a type, by any import path; there are exactly two types and no "unknown"
- [ ] In code, this type is named for how the order is fulfilled, so it can't be confused with TCGplayer's Normal/Direct order type
- [ ] Orders from TCGplayer get their type from the delivery type; an order without one is rejected alone, with its specific reason, as today
- [ ] Orders from TCGplayer store the customer order time from the order details, with no extra API call; a missing or unusable date still imports the order, without a time
- [ ] The time zone conversion is in one place, and the assumption it makes is written down for the person who checks it
- [ ] Uploading a PDF needs a type: Import orders stays disabled until a file and a type are chosen, and the server refuses an upload without one and creates nothing
- [ ] Orders already in the database become shipping, with no order time
- [ ] No screen shows the import time as an order's time; an order with no known time shows none
- [ ] The synthetic TCGplayer source includes order dates, a missing date and a missing delivery type, built only from the published format
- [ ] Cancelling, slow imports and TCGplayer being down work as before
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
