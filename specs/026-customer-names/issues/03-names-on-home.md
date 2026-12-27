# 03: Names on Home

**What to build:** Home shows whose order is next, whose order you're holding, who is picking whose order, and whose order needs attention.

**Blocked by:** 01: Names arrive and show in Orders

**Status:** done

**Spec:** user stories 2, 3, 5, 6, 7, 8 in [`spec.md`](../spec.md)
**Prototype:** `#home`, every state ([`mockup.md`](../mockup.md))

- [x] The next order and the held order show the name with the full number under it, on a phone and a computer
- [x] "Being picked" has one line per order: "Sam is picking Priya Ramanathan", and "You are picking …" for your own, decided by employee and not by name
- [x] "Needs attention" leads with the customer's name
- [x] An order without a name shows its number in each of these places
- [x] Long names wrap and are never cut off
- [x] The counts, tabs and buttons work as before
- [x] A browser test covers Home at phone and computer size
- [x] Behaviour is written test-first; all existing tests pass
