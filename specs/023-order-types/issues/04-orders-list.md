# 04: New Orders list

**What to build:** Orders is one page with All, In-store pickup and Shipping tabs, a status filter and plain rows, with the longest-waiting customer at the top.

**Blocked by:** 02: Every order has a type and an order time

**Status:** ready-for-agent

**Spec:** user stories 28-34 in [`spec.md`](../spec.md)
**Prototype:** orders: normal, holding, taken, empty, loading, slow, error, lots, long, nothing matching the filter ([`mockup.md`](../mockup.md))

- [ ] Tabs show how many orders each holds; the filter works within the tab
- [ ] Computer: a row of status filters. Phone: one button beside the title that opens a panel with every status and its count for the current tab, and lights up when a filter is on
- [ ] Phone: the title, filter button and tabs stay in place while the list scrolls
- [ ] Rows show the order, type, number of cards, customer order time and status as in the prototype; the card count is a plain number with no color
- [ ] Sorted by customer order time, oldest first; orders with no time first, by import time; the order number breaks ties; picked and packed orders last
- [ ] Nothing matching the filter says so and offers any status
- [ ] Claiming an order someone else just took says who has it
- [ ] 130 or more orders stay usable, and long names and order numbers don't break the layout
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
