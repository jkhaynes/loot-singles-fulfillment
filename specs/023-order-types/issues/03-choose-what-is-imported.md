# 03: Managers choose what is imported

**What to build:** A manager chooses which types and statuses the store imports, and in-store pickups start coming in. Everyone can see the choice.

**Blocked by:** 02: Every order has a type and an order time

**Status:** ready-for-agent

**Spec:** user stories 1-10, 11 in [`spec.md`](../spec.md)
**Prototype:** import: normal, settings, settings-save-fails, processing-on, pickups-off, loading, error, one-rejected ([`mockup.md`](../mockup.md))

- [ ] The store starts with Ready To Ship and Received on and Processing off
- [ ] Any signed-in employee can read the choice; only a manager can change it, and the server refuses anyone else
- [ ] Nothing chosen can't be saved, in the page or by the server
- [ ] A failed save says nothing changed and keeps the manager's choices on screen
- [ ] For every combination of choices, an import brings in exactly those orders
- [ ] The search always sends the order status, pickup status and order type filters, none ever empty, including when a type is turned off
- [ ] Orders of a type that is turned off are skipped without being counted or reported
- [ ] An import uses the choices as they were when it started
- [ ] Changing the choice doesn't change or remove orders already in the app
- [ ] Pickups come in with all their lines, like shipping orders
- [ ] The result says how many pickups and how many shipping orders came in
- [ ] The deployment settings for open order and open pickup statuses are gone, and the README describes the choice in the app instead
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
