# 01: New look and navigation

**What to build:** The app takes on the approved design system and navigation. On a computer, a bar across the top holds Home, Orders, Import and Packing, with a menu under the person's name. On a phone, a bottom menu holds Home, Orders, Import and More. Apart from getting around and how they look, pages work as they do today.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Spec:** user stories 62-65 in [`spec.md`](../spec.md)
**Prototype:** more, employees; pick: claimed, shipping-free, other, issue, review, long, loading, error (without the type and order time, which come in ticket 2); loading, slow and error states of existing pages ([`mockup.md`](../mockup.md))

- [ ] The app's styles come from the approved design system (v2), with one copy of the tokens and component styles in the app
- [ ] Computer: the top bar shows Home, Orders with the number ready to pick, Import, and Packing with the number waiting; the current page is marked
- [ ] Computer: the menu under the person's name holds Manage Employees (managers only) and Log out
- [ ] Phone (under 700 px): the bottom menu shows Home, Orders, Import and More; it is hidden while picking an order
- [ ] Phone: More holds Packing with its count, Manage Employees (managers only) and Log out; it has no Delete orders
- [ ] Phone: every page starts with the same title bar; Home shows "Home" and the person's name instead of the greeting. The computer keeps the greeting
- [ ] Loading, slow, error and empty states on existing pages match the prototype, and error states offer Try again
- [ ] The order and picking screens match the prototype on both sizes; how cards are picked, reported and reviewed doesn't change, and more than one copy of a card still stands out in orange
- [ ] The PIN screen, Manage Employees, the scan box and the scanned order behave as before
- [ ] Nothing runs off the side at 320, 390 and 1280 px
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
