# Order types: in-store pickup and shipping

**Status:** ready-for-agent (approved by the owner 2026-12-23, including the architecture and changeability review)
**Branch:** `023-order-types`
**Date:** 2026-12-23
**Prototype:** [`mockup.md`](mockup.md), approved 2026-12-23, design system v2
**Related:** GitHub issue "Choose which TCGplayer order statuses to import" (#47)

## Problem Statement

Loot fills two kinds of singles orders: ones the customer collects in the store, and ones that ship. Different people may pull them, and the finished cards go to different places: pickups into a bin on the front desk, shipping orders to the back to be packed.

The app doesn't know the difference. It only imports shipping orders that are Ready To Ship. In-store pickups are skipped, so they are still picked on paper. Which orders come in can only be changed through deployment configuration. The app also shows when an order was imported, which tells a picker nothing about how long the customer has waited.

Orders also have to be looked after in two places. TCGplayer knows when an order has shipped, been collected or been cancelled, but the app never finds out. Finished orders stay on its list until someone clears them by hand, and a cancelled order can still be picked.

## Solution

Every order has a type: **In-store pickup** or **Shipping**.

- A manager chooses which types and statuses the store imports.
- Home and Orders let a picker work on one type or both.
- "Next" stays within the type being picked, oldest customer order first.
- The finish screen and the label say where the sleeve goes.
- Finished pickups never enter packing.
- "Get new orders" becomes "Update orders". It brings in new orders and takes off the ones finished or cancelled on TCGplayer, so staff manage an order's status only there.
- Managers can select and delete any orders from the list.

The screens, wording and states are those in the approved prototype. Where this spec and the prototype disagree, stop and ask the owner.

## User Stories

### Choosing what is imported

1. As a manager, I want to choose whether in-store pickups are imported, so that the app matches how the store is working.
2. As a manager, I want to choose which shipping statuses are imported (Ready To Ship, Processing), so that I decide when an order reaches pickers.
3. As a manager, I want the choice saved for the whole store, so that everyone's imports bring in the same orders.
4. As a manager, I want Ready To Ship and Received on and Processing off to begin with, so that the app is useful before I change anything.
5. As a manager, I want to be stopped from saving with nothing chosen, so that an import can't become meaningless.
6. As a manager, I want to be told if saving failed, and that nothing changed, so that I know what the next import will do.
7. As a manager, I want orders already in the app to stay when I change the choice, so that no work disappears.
8. As a picker, I want to see what gets imported but not change it, so that I know why an order is missing.

### Importing

9. As an employee, I want "Update orders" to bring in exactly the chosen types and statuses, so that I don't have to sort them.
10. As an employee, I want the result to say how many pickups and how many shipping orders came in, so that I know which work is waiting.
11. As an employee, I want an order TCGplayer gives no delivery type for to be refused and listed, so that nobody has to guess where it goes.
12. As an employee uploading a packing slip PDF, I want to say whether it holds pickups or shipping orders, so that every order has a type.
13. As an employee, I want the upload to stay unavailable until I choose, so that I can't forget.
14. As an employee, I want cancelling, slow imports and TCGplayer being down to work as they do today, so that nothing I rely on changes.

### Updating from TCGplayer

15. As the owner, I want an order's status managed only in TCGplayer, so that nobody has to clear the same order twice.
16. As an employee, I want one button that brings in new orders and clears finished ones, so that the list is right after one press.
17. As an employee, I want shipped and delivered orders to leave the list, so that it shows only work that's left.
18. As an employee, I want pickups marked Ready for Pickup or Picked Up to leave the list, so that collected orders don't pile up.
19. As an employee, I want cancelled orders to leave the list and be reported, so that nobody picks them.
20. As an employee, I want to be told which cancelled orders were already picked, or are in the Review area, and where they are, so that the cards go back on the shelf.
21. As a picker, I want an order I'm picking to stay until I release it, so that it doesn't vanish from my hands.
22. As a picker, I want to be told that the order I'm picking was cancelled or finished on TCGplayer, so that I stop.
23. As an employee, I want nothing removed when TCGplayer is down or can't find an order, so that a fault never hides real work.
24. As an employee, I want to be told when nothing has changed, so that I know the update worked.
25. As an employee, I want an order that becomes open again on TCGplayer to come back with its picking progress, so that a mistake there is easy to undo.
26. As an employee, I want orders uploaded from a packing slip updated too, so that they don't need special care.
27. As the owner, I want orders that leave the list kept in the records with their pick history, so that I can still answer who picked what.

### Finding work

28. As a picker, I want tabs for All, In-store pickup and Shipping with counts, so that I see only the orders I pull.
29. As a picker, I want to filter the list by status within a tab, so that I can find orders that need attention.
30. As a picker on a phone, I want the status filter in one button beside the title, so that the list gets the space.
31. As a picker, I want a clear message and a way back when nothing matches the filter, so that I don't think orders are missing.
32. As a picker, I want each row to show the order, type, number of cards, order time and status in plain text, so that the list is quick to scan.
33. As a picker, I want the time to always be when the customer ordered, and no time if that isn't known, so that a time always means one thing.
34. As a picker, I want the oldest customer orders first and picked and packed orders last, so that the longest wait is at the top.

### Starting and moving on

35. As a picker on a computer, I want Home to show the next pickup and the next shipping order side by side, so that I can start either.
36. As a picker on a phone, I want All, Pickup and Shipping tabs on Home, so that I can stay on my kind of order.
37. As a picker on a phone, I want All to show both next orders, so that neither type is hidden.
38. As a picker, I want to be told if someone just started the order I chose, and be shown the next one, so that I can carry on.
39. As a picker, I want "Next pickup" or "Next shipping order" after finishing, so that I stay on the type I'm pulling.
40. As a picker, I want to be told when a type has run out and be offered the other, so that I'm never at a dead end.
41. As a picker already holding an order, I want Home to offer to resume it, so that I don't leave it half done.

### Finishing

42. As a picker, I want a finished pickup to say "Put it in the Pickup bin on the front desk", so that the sleeve goes to the right place.
43. As a picker, I want a finished shipping order to say "Take it to the Back to be packed", so that it reaches packing.
44. As a picker, I want an order with an unresolved issue, or a product nobody looked at, to send me to the review area whatever its type, so that it isn't handed over, shipped or offered to the next picker.
45. As anyone holding a sleeve, I want its label to say PICKUP or SHIP in black and white, so that I know where it goes without scanning.
46. As a customer, I want nothing about me on the label, so that a dropped label reveals nothing.

### Packing

47. As a packer, I want only shipping orders in Waiting to be packed and its count, so that the number is my real work.
48. As a packer who scans a pickup's label, I want to be told it goes in the pickup bin, so that I don't pack it.
49. As a packer, I want scanning, packing slips and marking an order packed to work as they do today for shipping orders.

### Deleting

50. As a manager on a computer, I want to tick several orders and delete them together, so that clearing up is quick.
51. As a manager, I want select all to take every order shown, so that it does what it says.
52. As a manager, I want my ticks cleared when I change tab or filter, so that I can't delete something I can't see.
53. As a manager, I want to delete any order, claimed or not, so that the list can always be cleaned up.
54. As a manager, I want to be told before deleting who is picking, what has an issue and what is already picked or packed, so that I know what I'm interrupting.
55. As a manager, I want to be told that orders still open on TCGplayer come back on the next update, so that I'm not surprised and nothing is picked twice.
56. As a manager, I want to type DELETE when I delete several orders and some have been started or finished, or when I delete every order, so that a slip isn't costly.
57. As a manager, I want an order somebody starts while I'm confirming to be kept, and to be told, so that their work isn't lost.
58. As a manager on a phone, I want to delete one order from its own page, so that I can fix a mistake away from the desk.
59. As a picker whose order was deleted, I want to be told it no longer exists, so that I stop pulling it.
60. As the owner, I want deleted orders kept in the records with their pick history, so that I can still answer who picked what.
61. As a picker, I want no delete controls, and the server to refuse me, so that I can't remove an order.

### Getting around

62. As an employee on a phone, I want a bottom menu with Home, Orders, Import and More, hidden while I'm picking, so that it's in reach but never in the way.
63. As an employee on a computer, I want a top bar with Home, Orders, Import and Packing, with how many orders are ready to pick and waiting to be packed, so that I see the work from any page.
64. As a manager, I want Manage Employees under my name on a computer and in More on a phone, so that I can find it.
65. As an employee, I want every screen to have a clear loading, slow, empty and error state, so that I always know what's happening.

## Implementation Decisions

### Order type

- An order's type is a required part of an order, with exactly two values: in-store pickup and shipping. There is no "unknown". It is set when the order is created. Only an update from TCGplayer can correct it, because TCGplayer's data is authoritative: for example when the wrong type was chosen for an upload.
- An imported order can't become an order without a type. The check sits where imported data becomes an order, so both import paths go through it.
- TCGplayer already uses "order type" for Normal and Direct. In code, that setting keeps TCGplayer's meaning and this one is named for how the order is fulfilled, so the two can't be confused.
- From TCGplayer, the type comes from the order's delivery type: In-Store Pickup is a pickup, any other delivery type is shipping. A missing delivery type still rejects that order alone, with a specific reason.
- From a packing slip PDF, the type is the uploader's choice, sent with the file and required by the server. The parser doesn't guess it.

### Customer order time

- An order gains an optional time the customer ordered. It comes from the order date in TCGplayer's order details, a response the import already reads, so it costs no extra API calls.
- If TCGplayer sends no usable date, the order is still imported, without a time. PDF orders have none until an update finds them on TCGplayer.
- TCGplayer's documentation doesn't say which time zone the date uses. The conversion lives in one place. Right after release a person compares one order with the seller portal and says only whether the times match (see Further Notes).
- The import time is still stored, but no screen shows it as an order's time.
- "Oldest first" means by customer order time. Orders with no known time come before the rest, by import time. The order number breaks ties, so the order is always the same.

### Import settings

- The store has one saved set of choices: Ready To Ship, Processing and Received, each on or off. The migration creates it as on, off, on. At least one must be on, and the server enforces that.
- Any signed-in employee can read it. Only a manager can change it, and the server enforces that.
- It replaces the deployment settings for open order statuses and open pickup statuses, which are removed so there is one source of truth. The Normal/Direct setting stays in configuration.
- An import reads the choices once, when it starts. A change applies from the next import.
- The search still always sends the order status, pickup status and Normal filters together. **Turning a type off must never drop its filter:** TCGplayer would then return every past order of that type. Instead, the filter is still sent with a valid status, and orders of the type that is off are skipped by delivery type, uncounted and unreported, as pickups are today.
- A settings change never changes or removes orders already in the app. Only their status on TCGplayer does.

### Updating from TCGplayer

- One press does two things, in this order: check the orders already here, then import new ones.
- **Which orders are checked:** every order in the app that hasn't been closed or deleted, whatever its type, its source or the current settings.
- **How:** their current details are read by order number, many at a time, using a request the import already makes. An order missing from the open-order search is never taken as finished: only its own status counts.
- **What closes an order:** for shipping, Shipped, Delivered or Cancelled. For a pickup, Ready for Pickup, Picked Up or Cancelled. Every other status, a missing status, or an order TCGplayer doesn't return leaves it as it is. These statuses are found by name, like the import's, and a missing name stops the update before anything changes.
- **All or nothing for the check:** the closures are applied together, once every status has been read. If TCGplayer fails before that, nothing changes. A failure or cancel after that keeps them, as it keeps orders already imported.
- **Closed is not deleted.** A closed order records why (finished or cancelled) and when the app learned it. It leaves every working list and count and can't be claimed or packed. Its lines, claims, issues and pick history are untouched, but its stored packing slip is deleted: it holds a customer's address, and a closed order is never packed (owner, 2026-12-23). If the order opens again, its slip is printed from TCGplayer. It still counts as already imported, so it can't come in twice.
- **Being picked:** a closed order that someone holds stays visible until they release it, then leaves the list without another update. Its page offers only Release. The server refuses to record picks on it or give it a finish label.
- **Same moment:** closing and claiming the same order can't both take effect unseen. Either the claim is refused, or the order counts as being picked.
- **Open again:** if TCGplayer later shows a closed order in a status that is currently imported, the next update puts it back with its progress.
- The update also sets the type and customer order time on orders already here, from the same details.
- The result reports new orders by type, how many finished, how many were cancelled, each cancelled order that was already picked and where it is, each cancelled order that is in the Review area (it needs attention and nobody holds it: "{order} is in the Review area. Take it out and put the cards away.", owner, 2026-12-24), and each closed order that is still being picked. It is logged as counts, with no customer data.
- The app only reads from TCGplayer. Picking or packing here never changes an order there.
- Marking an order packed stays available but is no longer needed: a shipping order leaves Waiting to be packed when it is marked packed here or shipped on TCGplayer.

### Finding and claiming

- The order list gives, for each order, its type, total number of cards, customer order time, status and who is picking it. It no longer says whether an order can be deleted, since any can.
- The tabs, filter and counts work on the list the page already loads. No paging or search is added.
- Home gets, for each type, the number ready and the next order, plus the counts and names the prototype shows for needs attention, being picked and waiting to be packed.
- "Start picking" on Home claims the order shown on the card. If someone else got it first, the page says who and shows the next one.
- "Next pickup" and "Next shipping order" ask the server for the next order of that type and claim it in one step. Two people pressing at once get different orders. The existing exclusive-claim safeguards don't change.
- When that type has none left, the server says so and the page offers the other type.

### Finishing, label and packing

- The finish screen and label use the order's type. Held orders go to the review area whichever type they are, and the label carries HOLD as well as the type.
- An order finished with a product nobody looked at goes to the review area too, so it shows as Needs Attention, not Ready, and "Next" never offers it. It stays that way, also while someone picks it again, until every product is picked. Releasing an order without finishing it still puts it back to Ready (owner, 2026-12-24).
- The label's type is readable in black and white. It carries no customer data. The QR code and barcode don't change.
- A pickup's last status here is Picked. It leaves the list when TCGplayer shows it as Ready for Pickup or Picked Up. Waiting to be packed, and every count of it, means Picked shipping orders only, defined once and used by both Home and Packing.
- Opening or scanning a pickup at the packing desk shows the order, says it goes in the pickup bin and offers no way to pack it. The server also refuses to mark a pickup packed, with its own reason, and the page shows that reason instead of "already packed".
- A packing slip is not stored for an order uploaded as a pickup. Slips exist only for packing, so keeping one would hold a customer's address for no purpose.

### Deleting

- There is one delete operation, which takes a list of orders. Deleting one is a list of one. It replaces the single delete, delete-all and deletion-summary operations.
- Before confirming, the page asks the server about the selected orders: how many of each type, who is picking, how many have issues, are started, picked or packed, whether this is every order in the store, and the server's time.
- The delete request sends that time back. An order whose current claim began after it is kept and reported by number and picker. Everything else in the list is deleted. An order already deleted by someone else counts as done, not as an error.
- Any order can be deleted in every environment. The deployment setting that protected claimed orders on production is removed.
- Deletion otherwise stays as it is: managers only, hidden rather than erased, history kept, who and when recorded, the stored packing slip removed, and a later import creating a fresh copy.
- Deleting an order frees its picker to claim another. Their next action on it says it no longer exists.
- Each deletion is logged with who did it and how many were deleted and kept, with no customer data.

### Screens

- The design system's tokens and component styles become the app's own for the screens in the prototype. The PIN screen, Manage Employees, the scan box and the scanned order keep their current behaviour.
- The width where the layout changes is the prototype's: phone below 700 px.

### Data changes

- Orders: a required type and an optional customer order time.
- Orders: why an order was closed and when, both empty while it is open.
- Orders: whether someone has finished picking it.
- A one-row table for the import settings.
- Existing orders are marked Shipping by the migration, because the app imports only shipping orders today. The first update corrects any that are pickups. See "Orders already in the app" below.

### Architecture and changeability review

| Question | Answer |
|---|---|
| Responsibility | The TCGplayer adapter turns delivery type and date into the app's own values. The shared importer creates orders. The update decides which existing orders are closed. The settings hold what to import. The order queue decides what is next. Packing decides what can be packed. |
| Boundaries | TCGplayer's ids and status names stay inside the adapter. Screens never work out the type. The PDF parser knows nothing about types. |
| Dependencies | The adapter depends on the app's idea of an order type, never the reverse. No new outside dependency. |
| Likely variation | Another importable status; another type; different drop-off places. |
| Cost of the next case | A status: one setting, one filter value, one checkbox. A type: one value, plus its tab, finish text and label word. A place name: text only. |
| Failures | Missing delivery type: that order is rejected. Missing date: no time shown. Missing or unknown status: the order stays. Nothing chosen: refused. No type on an upload: refused. Taken order, claimed-while-deleting and pickup-at-packing each have their own reason. |
| Domain integrity | Data becomes an order only in the shared importer, which requires a type. |
| Testability | Everything is reachable through the web API with the synthetic TCGplayer source, and through the browser. |
| Abstractions | None added. No plug-in design for types, statuses or places. |
| Simplicity | Three on/off settings instead of a general rule editor. One delete operation instead of three. Tabs and filters in the page instead of new queries. |

### Rules this replaces

- Spec 020, FR-010: an order already in the app is still never created again, but an update can now close, reopen or correct it.
- Spec 020, FR-004: pickups no longer always skipped; statuses chosen in the app, not in configuration.
- Spec 021, FR-011 to FR-014 and FR-020 to FR-023: claimed orders can be deleted on production, and the row menu and delete-all are replaced by selecting rows. FR-010 and FR-015 to FR-019 still apply.
- PRD, to be recorded as version 0.8 once this spec is approved: §10 (what "next" means), §20 (orders closed from TCGplayer; Picked is a pickup's last status here), §21 (Home), §22 and §22.1 (where a finished order goes; type on the label), §25 (types and statuses; type required on upload; updating existing orders), §27 (no slip stored for pickups).

## Testing Decisions

A good test does what a person or the page does and checks what comes back or appears. It doesn't check how the code is arranged. All behaviour is written test-first.

**Where to test.** No new kinds of test are needed:

1. **The web API with a real SQL Server and the synthetic TCGplayer source.** This is the main place, and covers nearly every rule here.
2. **The browser (Playwright)** for the critical flows: change the settings and update, see finished orders leave, pick pickups in a row until they run out, finish each type, pack a shipping order, refuse a pickup at packing, select and delete.
3. **Page tests** for the states in the prototype, such as slow, error, empty and wording.

**What must be covered**

- For each combination of settings: which orders come in, and that all three search filters are always sent and never empty, including with a type turned off.
- A missing delivery type, a missing date, and pickups with real lines. The synthetic source needs pickup orders with lines and order dates, made from TCGplayer's published format only.
- Every TCGplayer status for each type: which close an order and which don't, including unknown, missing and not returned.
- TCGplayer failing partway through the check closes nothing.
- An order closed while being picked, then released; a claim and a closure at the same moment; a closed order that opens again; one uploaded from a PDF; one with the wrong type.
- Closed orders are missing from every list and count, can't be claimed or packed, keep their history and are never imported twice.
- Two people asking for the next order of one type at the same time get different orders. A type never leaks into the other.
- Order of the queue, including orders with no time and equal times.
- A claim made while a delete is being confirmed is kept; a claim made before is deleted; two deletes at once both succeed.
- Pickers are refused when changing settings and deleting.
- Pickups missing from the packing list and both counts, and refused when marked packed.
- An upload without a type is refused and creates nothing. A pickup upload stores no slip.
- The label's type, with and without HOLD, and no customer data on it.

**Prior art:** the existing tests for the TCGplayer import, claim races, order deletion, the packing desk and the awaiting-packing count, and the browser tests for the same areas. Tests that say claimed orders can't be deleted on production are changed to the new rule, not removed.

## Out of Scope

- Recording in the app that a customer collected a pickup. That is done on TCGplayer.
- A screen for looking up closed orders.
- Telling customers their order is ready.
- Sending anything back to TCGplayer, such as marking a pickup ready.
- Automatic or scheduled updates: the list changes only when someone presses the button.
- Choosing statuses for a single update.
- Statuses other than Ready To Ship, Processing and Received, and Direct orders.
- Changing an order's type by hand. Only an update from TCGplayer corrects it.
- Setting which types a person may pick. Anyone can pick either.
- Changing how orders are picked card by card, image matching, the PIN screen or Manage Employees.
- Deleting several orders on a phone.
- Restoring a deleted order.
- Tracking refunds. Only a cancelled status closes an order; a partly refunded one stays.

## Further Notes

### Orders already in the app

Nobody has to delete and re-import. The first "Update orders" after the release checks every order already here, sets its type and customer order time, and closes the ones finished or cancelled. Until then they count as shipping and show no time.

### Checks a person must do

Agents must not call TCGplayer or see its responses, so a person checks these with Loot's own account, right after release (Product Owner decision, 2026-12-25), and reports only yes or no:

- Pickups come in, with their cards, and none that were already collected.
- The order time matches the seller portal. The app reads TCGplayer's date as UTC, because the documentation doesn't say. If the times differ by whole hours, that assumption is wrong and one method changes (`TcgplayerOrderTime`).
- An order marked Shipped, one marked Ready for Pickup and one that was cancelled each leave the list after an update.
- With pickups turned off, none come in; with shipping turned off, none come in.

### TCGplayer rules

The import makes the same kinds of calls as today, inside the same rate limit and with the same identification. Including pickups adds the calls for each pickup's cards. Checking existing orders adds about one call for every 50 orders on the list.
