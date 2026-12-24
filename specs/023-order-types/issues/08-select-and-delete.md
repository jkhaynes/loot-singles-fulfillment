# 08: Select and delete orders

**What to build:** A manager on a computer ticks orders and deletes them together. Any order can be deleted, claimed or not.

**Blocked by:** 04: New Orders list

**Status:** ready-for-agent

**Spec:** user stories 50-61 in [`spec.md`](../spec.md)
**Prototype:** orders: rows selected, delete confirmation, order claimed while being deleted; pick: gone, delete on a phone ([`mockup.md`](../mockup.md))

- [ ] Computer: managers see a checkbox on each row and one for every order shown; ticking shows one bar with the number selected, Delete and Clear
- [ ] Changing tab or filter clears the ticks
- [ ] The menu on each row and "Delete orders…" are gone
- [ ] Phone: a manager deletes one order from its own page
- [ ] One delete operation takes a list of orders and replaces the single delete, delete-all and deletion summary
- [ ] The confirmation says how many of each type, who is picking, how many have issues, are started, or are picked or packed, and that orders still open on TCGplayer come back
- [ ] DELETE must be typed when deleting several orders and any has been started or finished, or when deleting every order
- [ ] Orders in any state can be deleted in every environment; the deployment setting that protected claimed orders is removed
- [ ] An order claimed after the confirmation was shown is kept, and the page names it and the picker; the rest are deleted. Tested against a real database
- [ ] An order someone else already deleted counts as done
- [ ] Deleted orders stay hidden, keep their history and record who deleted them and when; the stored slip is removed; a later import makes a fresh copy
- [ ] The picker of a deleted order is told it no longer exists and can claim another
- [ ] Pickers see no delete controls and the server refuses them
- [ ] Each deletion is logged with who and how many, with no customer data
- [ ] Tests of the old production rule are changed to the new one, not removed
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
