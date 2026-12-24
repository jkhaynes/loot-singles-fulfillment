# 06: Finishing an order and picking the next

**What to build:** The finish screen and the label say where the sleeve goes, and "Next" stays on the type being picked.

**Blocked by:** 05: New Home

**Status:** ready-for-agent

**Spec:** user stories 39, 40, 42-46 in [`spec.md`](../spec.md)
**Prototype:** finish: pickup, shipping, held, runs-out ([`mockup.md`](../mockup.md))

- [ ] Finish picking is offered on a computer as well as on a phone, as in the prototype
- [ ] A finished pickup says "Put it in the Pickup bin on the front desk"; a finished shipping order says "Take it to the Back to be packed"
- [ ] An order with an unresolved issue goes to the review area, whichever type it is
- [ ] The label says PICKUP or SHIP, readable in black and white, and HOLD as well when held
- [ ] The label carries no customer data; its QR code and barcode are unchanged
- [ ] "Next pickup" and "Next shipping order" claim the oldest order of that type in one step on the server, and never the other type
- [ ] Two people pressing Next at once get different orders, tested against a real database
- [ ] When the type has run out, the page says so and offers the other type; with neither left, it offers Home
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
