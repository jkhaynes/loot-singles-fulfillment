# 07: Packing is for shipping orders only

**What to build:** Finished pickups never reach packing.

**Blocked by:** 02: Every order has a type and an order time

**Status:** ready-for-agent

**Spec:** user stories 47-49 in [`spec.md`](../spec.md)
**Prototype:** packing: waiting list, empty ([`mockup.md`](../mockup.md))

- [ ] Waiting to be packed lists only picked shipping orders, in the plain rows from the prototype
- [ ] Every count of orders waiting to be packed uses that same rule, defined once: Home, the top bar and More
- [ ] Opening or scanning a pickup at the packing desk shows the order, says it goes in the pickup bin and offers no way to pack it
- [ ] The server refuses to mark a pickup packed, with its own reason, and the page doesn't call it "already packed"
- [ ] No packing slip is stored for an order uploaded as a pickup
- [ ] Scanning, slips, the slip access log and marking packed work as before for shipping orders
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
