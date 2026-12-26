# 05: New Home

**What to build:** Home shows the next pickup and the next shipping order, and starts either with one press.

**Blocked by:** 02: Every order has a type and an order time

**Status:** done

**Spec:** user stories 35-38, 41 in [`spec.md`](../spec.md)
**Prototype:** home: all states ([`mockup.md`](../mockup.md))

- [x] Computer: both next orders side by side, each with Start picking; no tabs
- [x] Phone: All, Pickup and Shipping tabs; All shows both next orders with their own buttons, the others show one
- [x] The next order of a type uses the same sorting as the Orders list
- [x] Start picking claims the order shown on the card; if someone else got it first, the page says who and shows the next one
- [x] A person already holding an order is offered Resume instead
- [x] A type with nothing ready says so, still shows the other, and says when pickups aren't being imported
- [x] Needs attention, being picked and waiting to be packed show as in the prototype and link to the right place
- [x] Two people starting the same order at the same moment never both get it
- [x] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
