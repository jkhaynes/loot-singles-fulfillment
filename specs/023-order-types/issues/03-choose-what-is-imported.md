# 03: Managers choose what is imported

**What to build:** A manager chooses which types and statuses the store imports, and in-store pickups start coming in. Everyone can see the choice.

**Blocked by:** 02: Every order has a type and an order time

**Status:** done

**Spec:** user stories 1-10, 11 in [`spec.md`](../spec.md)
**Prototype:** import: normal, settings, settings-save-fails, processing-on, pickups-off, loading, error, one-rejected ([`mockup.md`](../mockup.md))

- [x] The store starts with Ready To Ship and Received on and Processing off
- [x] Any signed-in employee can read the choice; only a manager can change it, and the server refuses anyone else
- [x] Nothing chosen can't be saved, in the page or by the server
- [x] A failed save says nothing changed and keeps the manager's choices on screen
- [x] For every combination of choices, an import brings in exactly those orders
- [x] The search always sends the order status, pickup status and order type filters, none ever empty, including when a type is turned off
- [x] Orders of a type that is turned off are skipped without being counted or reported
- [x] An import uses the choices as they were when it started
- [x] Changing the choice doesn't change or remove orders already in the app
- [x] Pickups come in with all their lines, like shipping orders
- [x] The result says how many pickups and how many shipping orders came in
- [x] The deployment settings for open order and open pickup statuses are gone, and the README describes the choice in the app instead
- [x] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
