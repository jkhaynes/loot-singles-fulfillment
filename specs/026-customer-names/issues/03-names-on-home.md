# 03: Names on Home

**What to build:** Home shows whose order is next, whose order you're holding, who is picking whose order, and whose order needs attention.

**Blocked by:** 01: Names arrive and show in Orders

**Status:** ready-for-agent

**Spec:** user stories 2, 3, 5, 6, 7, 8 in [`spec.md`](../spec.md)
**Prototype:** `#home`, every state ([`mockup.md`](../mockup.md))

- [ ] The next order and the held order show the name with the full number under it, on a phone and a computer
- [ ] "Being picked" has one line per order: "Sam is picking Priya Ramanathan", and "You are picking …" for your own, decided by employee and not by name
- [ ] "Needs attention" leads with the customer's name
- [ ] An order without a name shows its number in each of these places
- [ ] Long names wrap and are never cut off
- [ ] The counts, tabs and buttons work as before
- [ ] A browser test covers Home at phone and computer size
- [ ] Behaviour is written test-first; all existing tests pass
